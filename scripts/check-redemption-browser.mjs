import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'

// Isolated database and browser, synthetic data only.
const directory = await mkdtemp(join(tmpdir(), 'fin2-redemption-browser-'))
const socket = createServer()
await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
const port = socket.address().port
await new Promise(resolve => socket.close(resolve))
const server = spawn(process.execPath, ['scripts/dev-server.mjs'], {
  cwd: new URL('..', import.meta.url),
  env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), LOCAL_DB_PATH: join(directory, 'test.sqlite') },
  stdio: ['ignore', 'pipe', 'pipe']
})
let browser
try {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Servidor de teste não iniciou.')), 10000)
    server.stdout.on('data', chunk => { if (String(chunk).includes('disponível em')) { clearTimeout(timeout); resolve() } })
    server.once('exit', code => { clearTimeout(timeout); reject(new Error(`Servidor de teste encerrou: ${code}`)) })
  })
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`http://127.0.0.1:${port}`)
  await page.locator('[data-open-local]').click()
  await page.evaluate(async () => {
    const { state, updatePlan, updateCashFlow, setCurrency } = await import('/src/app/state.js')
    setCurrency('BRL')
    updateCashFlow({ items: [], annualGoals: [], commitments: [], consortia: [] })
    const day = offset => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10)
    const base = { returnType: 'default', currency: 'BRL', liquidity: 'available' }
    updatePlan({ investments: [
      { ...base, id: 'cdb', name: 'CDB Teste', assetClass: 'fixed-income', amount: 50000, monthlyContribution: 500, balanceAsOf: day(60), balanceHistory: [{ date: day(240), amount: 48000, flow: 0 }, { date: day(60), amount: 50000, flow: 0 }] },
      { ...base, id: 'conta', name: 'Conta Teste', assetClass: 'cash', amount: 10000, monthlyContribution: 0, balanceAsOf: day(60) }
    ] })
    state.valuesHidden = false
    history.pushState(null, '', '/carteira')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  const holdings = () => page.evaluate(async () => {
    const { state } = await import('/src/app/state.js')
    return { total: state.plan.currentAssets, rows: Object.fromEntries(state.plan.investments.map(row => [row.id, row.amount])), closed: (state.plan.closedInvestments || []).map(row => row.name) }
  })
  const form = page.locator('[data-redemption-form]')
  const open = async () => { await page.locator('[data-redeem-investment="cdb"]').click(); await form.waitFor() }

  // Partial, with tax.
  await open()
  await form.locator('[name="redemptionAmount"]').fill('20.000,00')
  await form.locator('[name="redemptionDestination"]').selectOption('conta')
  assert.equal(await form.locator('[name="redemptionReceived"]').inputValue(), '20.000,00')
  await form.locator('[name="redemptionReceived"]').fill('19.500,00')
  const preview = await page.locator('[data-redemption-preview]').innerText()
  for (const value of ['30.000,00', '29.500,00', '500,00', '59.500,00']) assert.ok(preview.includes(value), `${value} ausente: ${preview}`)
  assert.equal(await form.locator('[data-redemption-contribution]').isVisible(), false)
  if (process.argv[2]) await page.screenshot({ path: join(process.argv[2], 'resgate-1366.png') })
  await page.setViewportSize({ width: 360, height: 740 })
  assert.ok(await page.locator('[data-redemption-dialog]').evaluate(node => node.scrollWidth <= node.clientWidth), 'Diálogo com rolagem lateral em 360 px.')
  if (process.argv[2]) await page.screenshot({ path: join(process.argv[2], 'resgate-360.png') })
  await form.locator('[type="submit"]').click()
  assert.deepEqual(await holdings(), { total: 59500, rows: { cdb: 30000, conta: 29500 }, closed: [] })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Carteira com rolagem lateral em 360 px.')

  // Undo.
  await page.locator('.toast__action').click()
  assert.deepEqual(await holdings(), { total: 60000, rows: { cdb: 50000, conta: 10000 }, closed: [] })
  await page.setViewportSize({ width: 1366, height: 900 })

  // More than the balance is refused and nothing changes.
  await open()
  await form.locator('[name="redemptionAmount"]').fill('60.000,00')
  await form.locator('[name="redemptionDestination"]').selectOption('conta')
  await form.locator('[type="submit"]').click()
  assert.match(await form.locator('[data-form-error]').innerText(), /maior que o saldo/)
  assert.equal((await holdings()).total, 60000)

  // Total.
  await form.locator('[data-redeem-all]').click()
  assert.equal(await form.locator('[data-redemption-contribution]').isVisible(), true)
  await form.locator('[name="redemptionContribution"]').selectOption('move')
  await form.locator('[type="submit"]').click()
  assert.deepEqual(await holdings(), { total: 60000, rows: { conta: 60000 }, closed: ['CDB Teste'] })
  await page.reload()
  await page.locator('[data-open-local]').click()
  await page.evaluate(() => { history.pushState(null, '', '/carteira'); window.dispatchEvent(new PopStateEvent('popstate')) })
  await page.locator('[data-closed-investments]').waitFor()
  assert.deepEqual(await holdings(), { total: 60000, rows: { conta: 60000 }, closed: ['CDB Teste'] })
  if (process.argv[2]) { await page.locator('[data-closed-investments] summary').click(); await page.locator('.investment-portfolio').scrollIntoViewIfNeeded(); await page.screenshot({ path: join(process.argv[2], 'encerrados-1366.png') }) }

  // Delete warns that the balance disappears.
  let message = ''
  page.once('dialog', dialog => { message = dialog.message(); dialog.dismiss() })
  await page.locator('[data-remove-investment="conta"]').click()
  assert.match(message, /não vai para nenhuma conta/)
  assert.equal((await holdings()).total, 60000)

  // Hidden values never open the form.
  await page.evaluate(async () => { const { state } = await import('/src/app/state.js'); state.valuesHidden = true })
  await page.locator('[data-redeem-investment="conta"]').click()
  assert.match(await page.locator('.toast').innerText(), /Mostre os valores/)
  assert.deepEqual(errors, [])
  console.log('Resgate parcial, desfazer, resgate total, encerrados, aviso de exclusão e privacidade validados.')
} finally {
  await browser?.close()
  if (server.exitCode === null) { server.kill(); await once(server, 'exit') }
  await rm(directory, { recursive: true, force: true })
}
