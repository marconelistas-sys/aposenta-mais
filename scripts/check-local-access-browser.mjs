import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'

// Account and plan copy with SQLite only: register, save, sign out, recover,
// sign in and restore. Uses its own server, database and browser profile.
const directory = await mkdtemp(join(tmpdir(), 'fin2-local-access-'))
const socket = createServer()
await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
const port = socket.address().port
await new Promise(resolve => socket.close(resolve))
const origin = `http://127.0.0.1:${port}`
const root = new URL('..', import.meta.url)
const env = { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), APP_ORIGIN: origin, LOCAL_DB_PATH: join(directory, 'test.sqlite') }
const server = spawn(process.execPath, ['scripts/dev-server.mjs'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
let browser
try {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Servidor de teste não iniciou.')), 10000)
    server.stdout.on('data', chunk => { if (String(chunk).includes('disponível em')) { clearTimeout(timeout); resolve() } })
    server.once('exit', code => { clearTimeout(timeout); reject(new Error(`Servidor de teste encerrou: ${code}`)) })
  })
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const errors = [], external = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => { if (/^https?:/.test(request.url()) && !request.url().startsWith(origin)) external.push(request.url()) })
  page.on('dialog', dialog => dialog.accept())
  const email = 'pessoa@example.com'
  const form = name => page.locator(`[data-auth-form="${name}"]`)
  const signIn = async password => {
    await page.goto(`${origin}/entrar`)
    await form('login').locator('[name="email"]').fill(email)
    await form('login').locator('[name="password"]').fill(password)
    await form('login').locator('[type="submit"]').click()
    await page.locator('[data-auth-logout]').first().waitFor()
    await page.locator('[data-open-local]').click()
    await page.evaluate(() => { history.pushState({}, '', '/perfil'); dispatchEvent(new PopStateEvent('popstate')) })
    await page.locator('#profile-save-copy').waitFor()
  }
  const income = value => page.evaluate(async value => {
    const { state, updateCashFlow } = await import('/src/app/state.js')
    if (value !== undefined) updateCashFlow({ ...state.cashFlow, recurringIncome: value })
    return state.cashFlow.recurringIncome
  }, value)

  await page.goto(`${origin}/entrar`)
  await page.locator('main a[href="/cadastro"]').click()
  await form('register').locator('[name="email"]').fill(email)
  await form('register').locator('[name="password"]').fill('senha-inicial-123')
  await form('register').locator('[name="acceptedTerms"]').check()
  await form('register').locator('[type="submit"]').click()
  await page.waitForFunction(() => /código de recuperação/.test(document.querySelector('[data-auth-feedback]')?.textContent || ''))

  await signIn('senha-inicial-123')
  await income(4321)
  await page.locator('[name="acceptedSyncConsent"]').check()
  await page.locator('#profile-save-copy [type="submit"]').click()
  await page.waitForFunction(() => /atualizada com seu consentimento/.test(document.querySelector('.toast-region')?.textContent || ''))
  await income(1)
  await page.locator('.sync-actions [data-sync-pull]').click()
  await page.waitForFunction(() => /aplicada neste navegador/.test(document.querySelector('.toast-region')?.textContent || ''))
  assert.equal(await income(), 4321)

  // A lost code is replaced from the terminal, without touching the plan.
  await page.locator('[data-auth-logout]').first().click()
  await page.waitForURL(`${origin}/inicio`)
  const code = execFileSync(process.execPath, ['--no-warnings', 'scripts/local-db.mjs', 'recovery'], { cwd: root, env, encoding: 'utf8' }).match(/pessoa@example\.com: (\S+)/)[1]
  await page.goto(`${origin}/recuperar-senha`)
  for (const [name, value] of Object.entries({ email, recoveryCode: code, password: 'senha-trocada-456', passwordConfirmation: 'senha-trocada-456' })) await form('recover').locator(`[name="${name}"]`).fill(value)
  await form('recover').locator('[type="submit"]').click()
  await page.waitForFunction(() => /novo código de recuperação/.test(document.querySelector('[data-auth-feedback]')?.textContent || ''))
  await signIn('senha-trocada-456')
  assert.equal(await income(), 4321)
  assert.match(await page.locator('.data-overview').innerText(), /Banco deste computador/)
  assert.deepEqual(external, [])
  assert.deepEqual(errors, [])
  console.log('Acesso local validado: cadastro, login, cópia e restauração no SQLite, novo código de recuperação e troca de senha, sem chamadas externas do navegador.')
} finally {
  await browser?.close()
  const exited = once(server, 'exit')
  server.kill('SIGTERM')
  await exited
  await rm(directory, { recursive: true, force: true })
}
