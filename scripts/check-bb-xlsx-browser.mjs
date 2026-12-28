import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { bbXlsxRows, syntheticBbXlsx } from './fixtures/bb-xlsx.mjs'

// Separate database and browser profile. Never confirm imports in the user's plan.
const directory = await mkdtemp(join(tmpdir(), 'fin2-bb-xlsx-browser-'))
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
  const page = await browser.newPage()
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  const payload = process.argv[2] ? await readFile(process.argv[2]) : syntheticBbXlsx()
  const upload = { name: 'Extrato conta corrente.xlsx', mimeType, buffer: payload }
  await page.goto(`http://127.0.0.1:${port}`)
  await page.locator('[data-open-local]').click()
  const navigate = path => page.evaluate(path => { history.pushState(null, '', path); window.dispatchEvent(new PopStateEvent('popstate')) }, path)
  await navigate('/extratos')
  assert.match(await page.locator('[data-statement-file]').getAttribute('accept'), /\.xlsx/)
  assert.match(await page.locator('[name="statement"]').getAttribute('accept'), /\.xlsx/)
  const records = () => page.evaluate(async () => (await import('/src/app/state.js')).state.cashFlow.items)
  const before = await records()
  const readUpload = async file => {
    await page.locator('[data-statement-file]').setInputFiles(file)
    await page.waitForFunction(() => document.querySelector('[data-statement-review-dialog]')?.open && !document.querySelector('[data-statement-confirm]')?.disabled)
  }
  await readUpload(upload)
  assert.equal(await page.locator('[data-statement-row]').count(), 7)
  assert.equal(await page.locator('[data-statement-selected-count]').innerText(), '7')
  assert.match(await page.locator('[data-statement-review-dialog]').innerText(), /Banco do Brasil \(BRL\)/)
  assert.deepEqual(await records(), before)
  const corrected = await page.locator('[data-statement-category]:enabled').first().getAttribute('data-statement-category')
  await page.locator(`[data-statement-category="${corrected}"]`).selectOption('shopping')
  await page.locator('[data-statement-confirm]').click()
  const saved = await records()
  assert.equal(saved.length, before.length + 7)
  const imported = saved.filter(item => item.statementReference?.startsWith('BB:XLSX:'))
  assert.equal(imported.length, 7)
  assert.equal(imported.filter(item => item.type === 'income').length, 1)
  assert.equal(imported.filter(item => item.type === 'expense').length, 6)
  assert.ok(imported.every(item => item.currency === 'BRL'))
  assert.ok(imported.some(item => item.categoryOrigin === 'confirmed' && item.categoryId === 'shopping'))
  await page.reload()
  await page.locator('[data-open-local]').click()
  await navigate('/orcamento')
  await page.locator('[data-open-budget-import]').click()
  assert.match(await page.locator('[data-statement-file]').getAttribute('accept'), /\.xlsx/)
  await readUpload({ ...upload, name: 'renamed.xlsx' })
  assert.match(await page.locator('.statement-review-summary').innerText(), /7 atualizações/)
  await page.locator('[data-statement-confirm]').click()
  const reimported = (await records()).filter(item => item.statementReference?.startsWith('BB:XLSX:'))
  assert.deepEqual(reimported.map(item => item.id).sort(), imported.map(item => item.id).sort())
  assert.ok(reimported.some(item => item.categoryOrigin === 'confirmed' && item.categoryId === 'shopping'))
  // The same reader also feeds account reconciliation and monthly analysis.
  const secondary = await page.evaluate(async ({ base64, mimeType }) => {
    const file = new File([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], 'account.xlsx', { type: mimeType })
    const { updateCashFlow } = await import('/src/app/state.js')
    updateCashFlow({ ledger: { accounts: [{ id: 'bb', name: 'BB', currency: 'BRL', openingBalance: 0, openingDate: '2025-01-01' }], movements: [] } })
    const { prepareLedgerStatement, ledgerStatementView } = await import('/src/features/accounts/statement-review.js')
    await prepareLedgerStatement(file, 'bb')
    const form = new FormData()
    form.set('statement', file); form.set('complete', 'on')
    const { readStatementAnalysis } = await import('/src/features/statements/statements.js')
    let analysisError = ''
    try { await readStatementAnalysis(form) } catch (error) { analysisError = error.message }
    return { reconciliations: ledgerStatementView.preview.rows.length, analysisError }
  }, { base64: payload.toString('base64'), mimeType })
  assert.equal(secondary.reconciliations, 7)
  assert.match(secondary.analysisError, /pelo menos dois meses/)
  // Invalid balances stop the upload before any movement is persisted.
  await navigate('/extratos')
  await page.locator('h1').filter({ hasText: 'Extratos bancários' }).waitFor()
  const invalid = bbXlsxRows()
  invalid.at(-1)[4] = '2.791,00'
  const beforeInvalid = await records()
  await page.locator('[data-statement-file]').setInputFiles({ name: 'invalid.xlsx', mimeType, buffer: syntheticBbXlsx({ rows: invalid }) })
  try {
    await page.waitForFunction(() => document.querySelector('.toast-region')?.textContent.includes('saldos'))
  } catch {
    throw new Error(JSON.stringify(await page.evaluate(() => ({ toast: document.querySelector('.toast-region')?.textContent, reason: document.querySelector('[data-statement-block-reason]')?.textContent }))))
  }
  assert.equal(await page.locator('[data-statement-review-dialog][open]').count(), 0)
  assert.deepEqual(await records(), beforeInvalid)
  // A valid upload still opens after the error.
  await readUpload(upload)
  await page.locator('[data-close-statement-review]').first().click()
  assert.deepEqual(errors, [])
  console.log('BB XLSX validado no navegador: prévia, 7 movimentos em BRL, confirmação, persistência, categorias, reimportação, conciliação, análise e rejeição de saldos inválidos.')
} finally {
  await browser?.close()
  const exited = once(server, 'exit')
  server.kill('SIGTERM')
  await exited
  await rm(directory, { recursive: true, force: true })
}
