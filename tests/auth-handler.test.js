import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'

import { createAuthHandler } from '../src/server/auth/auth-handler.mjs'
import { createRateLimiter } from '../src/server/auth/rate-limiter.mjs'
import { createLocalStore } from '../src/server/data/local-store.mjs'
import { sanitizeStoredState } from '../src/app/state-storage.js'
import { syncConsentVersion } from '../src/shared/sync-contract.js'
import { paymentCalendarEvents, paymentEventKey, linkCalendarPayment, paymentMatchStatus } from '../src/domain/calendar-payments.js'

const origin = 'http://127.0.0.1:4173'
const email = 'pessoa@example.com', password = 'senha-segura-123'

// Real handler and SQLite in memory. Any network use fails the test.
async function fixture(t, { env = {}, account = true, ...options } = {}) {
  const store = createLocalStore({ path: ':memory:' })
  const realFetch = globalThis.fetch
  globalThis.fetch = () => { throw new Error('Nenhuma chamada de rede é permitida.') }
  t.after(() => { globalThis.fetch = realFetch; store.close() })
  const handler = createAuthHandler({ localStore: store, env: { APP_ORIGIN: origin, ...env }, ...options })
  let cookie = '', owner = ''
  const call = async (path, { method = 'GET', body, headers = {}, remoteAddress = '127.0.0.1' } = {}) => {
    const request = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    Object.assign(request, { method, headers: { origin, cookie, 'x-plan-owner': owner, ...headers }, socket: { remoteAddress } })
    const response = { headers: {}, setHeader(name, value) { this.headers[name] = value }, writeHead(status, extra = {}) { this.status = status; Object.assign(this.headers, extra) }, end(text) { this.body = JSON.parse(text) } }
    await handler(request, response, new URL(path, origin))
    if (response.headers['Set-Cookie']) cookie = response.headers['Set-Cookie'].map(value => value.split(';')[0]).join('; ')
    return response
  }
  const post = (path, body, extra = {}) => call(path, { method: 'POST', body, ...extra })
  const login = async () => { const result = await post('/api/auth/login', { email, password }); owner = result.body.user?.id || ''; return result }
  if (account) await store.auth.signUp(email, password)
  return { store, call, post, login, owner: () => owner }
}
const copy = (state, expectedUpdatedAt = null) => ({ acceptedSyncConsent: true, consentVersion: syncConsentVersion, expectedUpdatedAt, state })

test('o acesso usa somente o banco local, sem configuração e sem rede', async t => {
  const f = await fixture(t, { account: false })
  assert.deepEqual((await f.call('/api/auth/status')).body, { provider: 'local', registrationRequired: true, configured: true, authenticated: false })
  assert.match((await f.post('/api/auth/login', { email, password })).body.error, /Nenhuma conta foi criada/)
  const registration = await f.post('/api/auth/register', { email, password, acceptedTerms: true })
  assert.equal(registration.status, 202)
  assert.match(registration.body.message, /código de recuperação/)
  await f.login()
  const status = (await f.call('/api/auth/status')).body
  assert.equal(status.authenticated, true)
  assert.equal(status.user.email, email)
})

test('rotas e cabeçalhos do antigo acesso à nuvem não existem mais', async t => {
  const f = await fixture(t)
  await f.login()
  for (const path of ['/api/auth/local-enable', '/api/auth/storage']) assert.equal((await f.post(path, { provider: 'supabase' })).status, 404)
  assert.equal((await f.call('/api/auth/confirm?token_hash=x&type=signup')).status, 404)
  assert.equal((await f.call('/api/sync/status', { headers: { 'x-storage-provider': 'supabase' } })).body.exists, false)
})

test('sessão antiga da nuvem é encerrada e pede novo login', async t => {
  const f = await fixture(t)
  const result = await f.call('/api/auth/status', { headers: { cookie: 'aposenta-access=token-antigo; aposenta-refresh=token-antigo' } })
  assert.equal(result.body.authenticated, false)
  assert.ok(result.headers['Set-Cookie'].every(value => value.includes('Max-Age=0')))
})

test('bloqueia escrita de outra origem e aceita o endereço do Mac na rede local', async t => {
  const f = await fixture(t, { env: { APP_ORIGIN: 'http://192.168.1.21:4173', APP_ALLOWED_ORIGINS: origin } })
  const login = from => f.post('/api/auth/login', { email, password: 'incorreta' }, { headers: { origin: from } })
  assert.equal((await login('http://192.168.1.21:4173')).status, 401)
  assert.equal((await login(origin)).status, 401)
  assert.equal((await login('http://192.168.1.99:4173')).status, 403)
  assert.equal((await login('')).status, 403)
})

test('produção sem aprovação jurídica mantém contas e cópias desativadas', async t => {
  const f = await fixture(t, { env: { NODE_ENV: 'production' } })
  assert.deepEqual((await f.call('/api/auth/status')).body, { configured: false, authenticated: false })
  assert.equal((await f.post('/api/auth/login', { email, password })).status, 503)
})

test('login cria cookies HttpOnly, não devolve tokens e não grava o plano', async t => {
  const f = await fixture(t)
  const result = await f.login()
  assert.equal(result.status, 200)
  assert.doesNotMatch(JSON.stringify(result.body), /token|local_/)
  assert.ok(result.headers['Set-Cookie'].every(value => value.includes('HttpOnly')))
  assert.equal((await f.call('/api/sync/status')).body.exists, false)
})

test('falha de login e dados inválidos usam mensagens genéricas', async t => {
  const f = await fixture(t)
  const wrong = await f.post('/api/auth/login', { email, password: 'incorreta' })
  const unknown = await f.post('/api/auth/login', { email: 'outra@example.com', password: 'incorreta' })
  assert.equal(wrong.status, 401)
  assert.deepEqual(wrong.body, unknown.body)
  assert.equal((await f.post('/api/auth/register', { email, password: 'curta', acceptedTerms: false })).status, 400)
  assert.equal((await f.post('/api/auth/recover', { email, recoveryCode: 'errado', password: 'nova-senha-segura' })).status, 400)
})

test('limita tentativas da mesma conta mesmo quando o endereço muda', async t => {
  const f = await fixture(t, { accountLimiter: createRateLimiter({ limit: 1 }) })
  const attempt = (address, account = email) => f.post('/api/auth/login', { email: account, password: 'incorreta' }, { remoteAddress: address })
  assert.equal((await attempt('10.0.0.1')).status, 401)
  assert.equal((await attempt('10.0.0.2', email.toUpperCase())).status, 429)
  assert.equal((await attempt('10.0.0.3', 'outra@example.com')).status, 401)
})

test('logout e troca de senha encerram a sessão', async t => {
  const f = await fixture(t)
  await f.login()
  const logout = await f.post('/api/auth/logout')
  assert.ok(logout.headers['Set-Cookie'].every(value => value.includes('Max-Age=0')))
  assert.equal((await f.call('/api/auth/status')).body.authenticated, false)
  await f.login()
  assert.equal((await f.post('/api/auth/password', { password: 'nova-senha-segura-123' })).body.authenticated, false)
  assert.equal((await f.post('/api/auth/login', { email, password })).status, 401)
  assert.equal((await f.post('/api/auth/login', { email, password: 'nova-senha-segura-123' })).status, 200)
})

test('cookie malformado não derruba a consulta de sessão', async t => {
  const f = await fixture(t)
  const result = await f.call('/api/auth/status', { headers: { cookie: 'aposenta-access=%E0%A4%A' } })
  assert.equal(result.status, 200)
  assert.equal(result.body.authenticated, false)
})

test('a cópia exige sessão, consentimento atual e a conta do plano aberto', async t => {
  const f = await fixture(t)
  assert.equal((await f.call('/api/sync/status')).status, 401)
  await f.login()
  assert.equal((await f.post('/api/sync/data', { ...copy({}), acceptedSyncConsent: false })).status, 400)
  assert.equal((await f.post('/api/sync/data', { ...copy({}), consentVersion: '2026-09-14-v15' })).status, 400)
  for (const method of ['GET', 'POST', 'DELETE']) assert.equal((await f.call('/api/sync/data', { method, headers: { 'x-plan-owner': 'outra-conta' } })).status, 409)
  assert.equal((await f.call('/api/sync/data', { headers: { 'x-plan-owner': '' } })).status, 428)
})

test('grava o documento sanitizado, recusa revisão antiga e exclui a cópia', async t => {
  const f = await fixture(t)
  await f.login()
  const saved = await f.post('/api/sync/data', copy({ plan: { currentAge: 48, secret: 'remover' }, token: 'remover' }))
  assert.equal(saved.status, 200)
  const stored = (await f.call('/api/sync/data')).body
  assert.equal(stored.state.plan.currentAge, 48)
  for (const key of ['token', 'valuesHidden']) assert.equal(key in stored.state, false)
  assert.equal('secret' in stored.state.plan, false)
  const missing = copy({}); delete missing.expectedUpdatedAt
  assert.equal((await f.post('/api/sync/data', missing)).status, 428)
  const stale = await f.post('/api/sync/data', copy({}))
  assert.equal(stale.status, 409)
  assert.match(stale.body.error, /cópia salva mudou/)
  assert.deepEqual((await f.call('/api/sync/data')).body, stored)
  assert.equal((await f.call('/api/sync/data', { method: 'DELETE' })).body.deleted, true)
  assert.equal((await f.call('/api/sync/data')).status, 404)
})

test('planos acima de 2 MB são salvos, e o limite tem mensagem clara', async t => {
  const f = await fixture(t)
  await f.login()
  const state = { plan: {}, filler: 'x'.repeat(3 * 1024 * 1024) }
  assert.equal((await f.post('/api/sync/data', copy(state))).status, 200)
  const large = await f.post('/api/sync/data', copy({ filler: 'x'.repeat(17 * 1024 * 1024) }))
  assert.equal(large.status, 413)
  assert.match(large.body.error, /grande demais/)
})

test('a cópia preserva pagamentos divididos entre meses', async t => {
  const f = await fixture(t)
  await f.login()
  const value = sanitizeStoredState({ currency: 'BRL', cashFlow: {
    items: [600, 400].map((amount, index) => ({ id: `bill${index}`, description: `Conta ${index}`, categoryId: 'housing', type: 'expense', recordKind: 'planned', frequency: 'occasional', amount, currency: 'BRL', startDate: index ? '2026-10-05' : '2026-09-05' })),
    ledger: { accounts: [{ id: 'bank', name: 'Conta', currency: 'BRL', openingDate: '2026-01-01', openingBalance: 2000 }], movements: [{ id: 'payment', accountId: 'bank', type: 'expense', date: '2026-09-10', amount: 1000 }] }
  } })
  for (const [month, amount] of [['2026-09', 600], ['2026-10', 400]]) {
    const event = paymentCalendarEvents(value.cashFlow, month).events[0]
    value.cashFlow.paymentMatches = linkCalendarPayment(value.cashFlow, { month, eventKey: paymentEventKey(event), movementId: 'payment', amount }, new Date('2026-09-14T12:00:00Z'))
  }
  assert.equal((await f.post('/api/sync/data', copy(value))).status, 200)
  const flow = (await f.call('/api/sync/data')).body.state.cashFlow
  assert.deepEqual(flow.paymentMatches, value.cashFlow.paymentMatches)
  for (const month of ['2026-09', '2026-10']) assert.equal(paymentMatchStatus(paymentCalendarEvents(flow, month).events[0], flow).status, 'linked')
})
