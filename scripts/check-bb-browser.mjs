import { checkOwnTransfers } from './check-own-transfers.mjs'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { syntheticBbPdf } from './fixtures/bb-pdf.mjs'
import { syntheticTkbPdf } from './fixtures/tkb-pdf.mjs'
import { syntheticRendimentoPdf } from './fixtures/rendimento-pdf.mjs'
import { emptyRevolutPages, syntheticRevolutPdf } from './fixtures/revolut-pdf.mjs'
import { syntheticInterCsv } from './fixtures/inter-csv.mjs'
import { syntheticSwissquotePdf } from './fixtures/swissquote-pdf.mjs'

// Always start a separate server, database and browser profile. Never use an
// existing instance or the user's local plan when testing confirmation.
const directory = await mkdtemp(join(tmpdir(), 'fin2-bb-browser-'))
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
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  // Reproduce the old server's MIME behavior. A .mjs reader fails in this
  // environment even if domain tests and a newly started server pass.
  await page.route('**/public/vendor/pdfjs/*.mjs', async route => {
    const response = await route.fetch()
    await route.fulfill({ response, contentType: 'application/octet-stream' })
  })

  const suppliedPath = process.argv[2]
  const payload = suppliedPath ? await readFile(suppliedPath) : syntheticBbPdf()
  const expected = suppliedPath ? { raw: 24, transfers: 7, budget: 17, income: 33512.28, expense: 15434.60 } : { raw: 13, transfers: 4, budget: 9, income: 10000, expense: 4703.24 }
  await page.goto(`http://127.0.0.1:${port}`)
  await page.locator('[data-open-local]').click()
  await page.evaluate(async () => {
    const { updateCashFlow } = await import('/src/app/state.js')
    updateCashFlow({ ledger: { accounts: [{ id: 'bb-test', name: 'BB Exemplo', currency: 'BRL', openingBalance: 0, openingDate: '2025-12-01' }], movements: [] } })
  })
  await page.locator('a[href="/orcamento?aba=resumo"]').filter({ visible: true }).first().click()
  await page.locator('[data-open-budget-import]').click()
  await page.evaluate(() => { window.bbTestMessages = []; new MutationObserver(() => { const message = document.querySelector('.toast-region')?.textContent; if (message) window.bbTestMessages.push(message) }).observe(document.querySelector('.toast-region'), { childList: true, subtree: true }) })
  const bbUpload = { name: 'automatic-detection.pdf', mimeType: 'application/pdf', buffer: payload }
  const upload = async files => {
    await page.locator('[data-open-budget-import]').click()
    await page.locator('[data-statement-file]').setInputFiles(files)
    try {
      await page.waitForFunction(() => document.querySelector('[data-statement-review-dialog]')?.open && document.querySelector('[data-statement-block-reason]')?.hidden, null, { timeout: 15000 })
    } catch { throw new Error(JSON.stringify({ messages: await page.evaluate(() => window.bbTestMessages), errors })) }
  }
  await upload(bbUpload)
  assert.equal(await page.locator('[data-statement-selected-count]').innerText(), String(expected.budget))
  assert.equal(await page.locator('[data-statement-row]').count(), expected.raw)
  // Detected applications can be marked for import, but start unselected.
  assert.equal(await page.locator('.statement-review-row').filter({ hasText: 'Aplicação/resgate' }).locator('[data-statement-row]:not(:checked):enabled').count(), expected.transfers)
  assert.equal(await page.locator('[data-statement-investment-target]').count(), expected.transfers)
  assert.match(await page.locator('[data-statement-review-dialog]').innerText(), /Formato detectado: Banco do Brasil \(BRL\)/)
  assert.match(await page.locator('.statement-review-summary').innerText(), new RegExp(`${expected.transfers} aplicações/resgates`))
  assert.equal(await page.locator('[data-statement-category] option:checked').filter({ hasText: /^Consórcio$/ }).count(), 6)
  assert.equal(await page.locator('[data-statement-mapping-details]').evaluate(element => element.open), false)
  const correctedRow = await page.locator('[data-statement-category]:enabled').first().getAttribute('data-statement-category')
  await page.locator(`[data-statement-category="${correctedRow}"]`).selectOption('shopping')
  await page.locator('[data-statement-confirm]').click()
  assert.match(await page.locator('.toast-region').innerText(), new RegExp(`${expected.budget} lançamentos importados`))
  assert.equal(await page.locator('.cash-item').count(), expected.budget)
  const originalIds = await page.locator('.cash-item [data-edit-cash-item]').evaluateAll(elements => elements.map(element => element.dataset.editCashItem).sort())
  await page.reload()
  await page.locator('[data-open-local]').click()
  await page.locator('a[href="/orcamento?aba=resumo"]').filter({ visible: true }).first().click()
  await page.locator('[data-open-budget-import]').click()
  await upload({ ...bbUpload, name: 'different-name.pdf' })
  assert.match(await page.locator('.statement-review-summary').innerText(), new RegExp(`${expected.budget} atualizações`))
  await page.locator('[data-statement-confirm]').click()
  assert.match(await page.locator('.toast-region').innerText(), new RegExp(`0 lançamentos importados. ${expected.budget} atualizados`))
  assert.deepEqual(await page.locator('.cash-item [data-edit-cash-item]').evaluateAll(elements => elements.map(element => element.dataset.editCashItem).sort()), originalIds)
  const secondaryFlows = await page.evaluate(async base64 => {
    const file = new File([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], 'no-bank-name.pdf', { type: 'application/pdf' })
    const { prepareLedgerStatement, ledgerStatementView } = await import('/src/features/accounts/statement-review.js')
    await prepareLedgerStatement(file, 'bb-test')
    const { readStatementAnalysis } = await import('/src/features/statements/statements.js')
    const form = new FormData()
    form.set('statement', file); form.set('complete', 'on')
    let requiresTwoMonths = false
    try { await readStatementAnalysis(form, { currency: 'BRL' }) }
    catch (error) { if (/pelo menos dois meses/.test(error.message)) requiresTwoMonths = true; else throw error }
    const { readStatementFile } = await import('/src/domain/statement-file.js')
    const { reviewStatementImport } = await import('/src/domain/statement-import.js')
    const { inspection } = await readStatementFile(file)
    const rows = reviewStatementImport(inspection).rows
    const budget = rows.filter(row => !row.internalTransfer).map(row => row.item)
    return { reconciliation: ledgerStatementView.preview.rows.length, requiresTwoMonths, excluded: rows.filter(row => row.internalTransfer).length, income: budget.filter(item => item.type === 'income').reduce((sum, item) => sum + item.amount, 0), expense: budget.filter(item => item.type === 'expense').reduce((sum, item) => sum + item.amount, 0) }
  }, payload.toString('base64'))
  assert.equal(secondaryFlows.requiresTwoMonths, true)
  assert.equal(secondaryFlows.reconciliation, expected.raw)
  assert.equal(secondaryFlows.excluded, expected.transfers)
  assert.ok(Math.abs(secondaryFlows.income - expected.income) < .001)
  assert.ok(Math.abs(secondaryFlows.expense - expected.expense) < .001)
  const mixed = [bbUpload, ...Array.from({ length: 11 }, (_, index) => ({ name: `tkb-${index}.pdf`, mimeType: 'application/pdf', buffer: syntheticTkbPdf({ month: index + 1, year: 2025, knownMerchants: true }) }))]
  await upload(mixed)
  assert.equal(await page.locator('[data-statement-selected-count]').innerText(), String(expected.budget + 33))
  assert.match(await page.locator('[data-statement-review-dialog]').innerText(), /Banco do Brasil \(BRL\).*TKB/)
  assert.match(await page.locator('.statement-review-summary').innerText(), /33 novos/)
  await page.locator('[data-statement-confirm]').click()
  assert.equal(await page.locator('.cash-item').count(), expected.budget + 33)
  await upload(mixed.reverse())
  assert.match(await page.locator('.statement-review-summary').innerText(), /0 novos/)
  assert.match(await page.locator('.statement-review-summary').innerText(), new RegExp(`${expected.budget + 33} atualizações`))
  await page.locator('[data-statement-confirm]').click()
  assert.equal(await page.locator('.cash-item').count(), expected.budget + 33)
  await checkOwnTransfers(page)
  // The closing balance of the latest statement of an account becomes its Caixa item.
  const tkbAccount = [10, 9].map(month => ({ name: `tkb-conta-${month}.pdf`, mimeType: 'application/pdf', buffer: syntheticTkbPdf({ month, year: 2026, knownMerchants: true, iban: 'CH00 0000 0000 0000 0000 1' }) }))
  const cashItems = () => page.evaluate(async () => (await import('/src/app/state.js')).state.plan.investments.filter(item => item.assetClass === 'cash').map(item => [item.name, item.nativeAmount ?? item.amount, item.balanceAsOf]))
  await upload(tkbAccount)
  assert.match(await page.locator('[data-statement-account-review]').innerText(), /Conta TKB \(CHF\)[\s\S]*17.253,60 em 31\/10\/2026/)
  assert.equal(await page.locator('[data-statement-account-target] option:checked').innerText(), 'Criar Conta TKB (CHF) em Caixa')
  await page.locator('[data-statement-confirm]').click()
  assert.deepEqual(await cashItems(), [['Conta TKB (CHF)', 17253.6, '2026-10-31']])
  await upload(tkbAccount)
  assert.match(await page.locator('[data-statement-account-review]').innerText(), /O Patrimônio já tem este saldo/)
  assert.equal(await page.locator('[data-statement-account-target]').isDisabled(), true)
  await page.locator('[data-statement-confirm]').click()
  assert.deepEqual(await cashItems(), [['Conta TKB (CHF)', 17253.6, '2026-10-31']])
  // Banco Rendimento: daily blocks, newest first, split across pages.
  await upload({ name: 'rendimento.pdf', mimeType: 'application/pdf', buffer: syntheticRendimentoPdf() })
  assert.match(await page.locator('[data-statement-review-dialog]').innerText(), /Formato detectado: Banco Rendimento \(BRL\)/)
  assert.equal(await page.locator('[data-statement-row]').count(), 14)
  assert.match(await page.locator('[data-statement-account-review]').innerText(), /Conta Rendimento \(BRL\)[\s\S]*2.721,58 em 03\/11\/2026/)
  await page.locator('[data-statement-confirm]').click()
  assert.deepEqual((await cashItems()).find(item => item[0] === 'Conta Rendimento (BRL)'), ['Conta Rendimento (BRL)', 2721.58, '2026-11-03'])
  // Swissquote: one section per currency, with the currency exchange out of the budget.
  await upload({ name: 'swissquote.pdf', mimeType: 'application/pdf', buffer: syntheticSwissquotePdf() })
  assert.match(await page.locator('[data-statement-review-dialog]').innerText(), /Formato detectado: Swissquote/)
  assert.equal(await page.locator('[data-statement-row]').count(), 5)
  assert.equal(await page.locator('[data-statement-selected-count]').innerText(), '3')
  const swissquoteBalances = await page.locator('[data-statement-account-review]').innerText()
  assert.match(swissquoteBalances, /Conta Swissquote \(CHF\)[\s\S]*1.234,50 em 31\/10\/2026/)
  assert.match(swissquoteBalances, /Conta Swissquote \(USD\)[\s\S]*950,00 em 31\/10\/2026/)
  await page.locator('[data-statement-confirm]').click()
  const swissquoteItems = (await cashItems()).filter(item => item[0].startsWith('Conta Swissquote'))
  assert.deepEqual(swissquoteItems, [['Conta Swissquote (CHF)', 1234.5, '2026-10-31'], ['Conta Swissquote (USD)', 950, '2026-10-31']])
  // Banco Inter: CSV newest first with running balance; the last balance goes to Patrimônio.
  await upload({ name: 'Extrato Inter.csv', mimeType: 'text/csv', buffer: Buffer.from(syntheticInterCsv()) })
  assert.match(await page.locator('[data-statement-review-dialog]').innerText(), /Formato detectado: Banco Inter \(BRL\)/)
  assert.equal(await page.locator('[data-statement-row]').count(), 7)
  assert.match(await page.locator('[data-statement-account-review]').innerText(), /Conta Inter \(BRL\)[\s\S]*1.033,00 em 30\/11\/2026/)
  await page.locator('[data-statement-confirm]').click()
  assert.deepEqual((await cashItems()).find(item => item[0] === 'Conta Inter (BRL)'), ['Conta Inter (BRL)', 1033, '2026-11-30'])
  // Revolut: a statement without movements and one split across two pages.
  const emptyRevolut = { name: 'revolut-vazio.pdf', mimeType: 'application/pdf', buffer: syntheticRevolutPdf(emptyRevolutPages()) }
  await page.locator('[data-open-budget-import]').click()
  await page.locator('[data-statement-file]').setInputFiles(emptyRevolut)
  await page.waitForFunction(() => /não tem movimentos/.test(document.querySelector('[data-statement-block-reason]')?.textContent || ''))
  assert.equal(await page.locator('[data-statement-confirm]').isDisabled(), true)
  await page.locator('[data-close-statement-review]').first().click()
  await upload([emptyRevolut, { name: 'revolut.pdf', mimeType: 'application/pdf', buffer: syntheticRevolutPdf() }])
  assert.match(await page.locator('[data-statement-review-dialog]').innerText(), /Formato detectado: Revolut/)
  assert.equal(await page.locator('[data-statement-row]').count(), 4)
  assert.match(await page.locator('[data-statement-account-review]').innerText(), /Conta Revolut \(CHF\)[\s\S]*909,85 em 31\/01\/2027/)
  await page.locator('[data-statement-confirm]').click()
  assert.deepEqual((await cashItems()).find(item => item[0] === 'Conta Revolut (CHF)'), ['Conta Revolut (CHF)', 909.85, '2027-01-31'])
  assert.deepEqual(errors, [])
  console.log(`BB validado: ${expected.raw} movimentos, ${expected.budget} lançamentos de orçamento, ${expected.transfers} aplicações/resgates separados, seis prestações preservadas, conciliação, cobertura mínima da análise, reimportação, lote misto de 12 PDFs com TKB, saldo final da conta no Patrimônio e extratos Banco Rendimento, Swissquote, Revolut e Banco Inter (CSV).`)
} finally {
  await browser?.close()
  const exited = once(server, 'exit')
  server.kill('SIGTERM')
  await exited
  await rm(directory, { recursive: true, force: true })
}
