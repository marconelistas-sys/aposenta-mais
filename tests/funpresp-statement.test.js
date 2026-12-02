import test from 'node:test'
import assert from 'node:assert/strict'
import { readXlsxSheet, isZipFile } from '../src/domain/xlsx-file.js'
import { isFunprespSheet, parseFunprespSheet } from '../src/domain/funpresp-statement.js'
import { applyPensionBalance, pensionBalanceTargets } from '../src/domain/pension-balance-import.js'
import { bundledExchangeRates } from '../src/shared/exchange-rates.js'
import { funprespEntries, funprespRows, syntheticFunprespXlsx, xlsxFromRows } from '../scripts/fixtures/funpresp-xlsx.mjs'

const read = async options => readXlsxSheet(new Uint8Array(syntheticFunprespXlsx(options)))
const parse = async options => { const { rows, writtenOn } = await read(options); return parseFunprespSheet(rows, { writtenOn }) }
const withEntry = (index, change) => funprespEntries.map((entry, position) => position === index ? change([...entry]) : entry)

test('Funpresp spreadsheet with values split at the decimal comma becomes the current pension balance', async () => {
  const sheet = await read()
  assert.equal(sheet.writtenOn, '2026-12-02')
  assert.equal(isFunprespSheet(sheet.rows), true)
  const snapshot = parseFunprespSheet(sheet.rows, { writtenOn: sheet.writtenOn })
  assert.deepEqual({ ...snapshot, summary: undefined, history: undefined }, { provider: 'funpresp', name: 'Funpresp', sourceAccount: 'funpresp:SJXX', currency: 'BRL', asOfDate: '2026-12-02', amount: 3227, summary: undefined, history: undefined })
  // Fee, FCBE and CAR are not reserves. Reversals reduce the balance.
  assert.deepEqual(snapshot.summary, { contributions: 6, first: '2024-12-23', last: '2026-11-24', units: 922, unitPrice: 3.5, participant: 3459.22, sponsor: 1000 })
})

test('Funpresp spreadsheet with one cell per value and stored zip entries gives the same balance', async () => {
  assert.equal((await parse({ layout: 'plain', method: 0 })).amount, 3227)
})

test('the balance date stays empty when the spreadsheet has no write date', async () => {
  const { rows } = await read()
  assert.equal(parseFunprespSheet(rows).asOfDate, '')
})

test('Funpresp spreadsheet is rejected when a row does not add up or units do not match the return', async () => {
  // RAN one cent off: value no longer equals fee + FCBE + CAR + RAN + RAS.
  await assert.rejects(parse({ entries: withEntry(0, entry => { entry[7] += 1; return entry }) }), /Linha 2: o valor da contribuição não confere/)
  // Units changed: this row's value per unit differs from the others.
  await assert.rejects(parse({ entries: withEntry(0, entry => { entry[9] = 400; return entry }) }), /Linha 2: reserva e rentabilidade não correspondem às cotas/)
  // Cents cell that cannot come from a two-digit fraction.
  const rows = funprespRows()
  rows[1][5] = { n: '183.0' }
  const { rows: parsed } = await readXlsxSheet(new Uint8Array(xlsxFromRows(rows)))
  assert.throws(() => parseFunprespSheet(parsed), /Não foi possível ler a linha 2/)
})

test('other spreadsheets and broken files are not taken for Funpresp', async () => {
  const other = xlsxFromRows([[{ s: 'data' }, { s: 'valor' }], [{ s: '01/12/2026' }, { n: '10' }]])
  const { rows } = await readXlsxSheet(new Uint8Array(other))
  assert.equal(isFunprespSheet(rows), false)
  assert.throws(() => parseFunprespSheet(rows), /Planilha não reconhecida/)
  assert.equal(isZipFile(new TextEncoder().encode('data;valor')), false)
  await assert.rejects(readXlsxSheet(new TextEncoder().encode('data;valor')), /não é uma planilha/)
  const truncated = new Uint8Array(syntheticFunprespXlsx()).slice(0, 200)
  await assert.rejects(readXlsxSheet(truncated), /inválida ou incompleta/)
})

test('the Funpresp balance updates the matching pension account in the portfolio', async () => {
  const snapshot = await parse()
  const plan = { investments: [
    { id: 'funpresp', name: 'funpresp', assetClass: 'pension', currency: 'BRL', amount: 1000, liquidity: 'restricted', returnType: 'ipca', returnValue: 0.04 },
    { id: 'bvk', name: 'BVK', assetClass: 'pension', currency: 'CHF', amount: 1000, liquidity: 'restricted', returnType: 'real', returnValue: 0.02 }
  ] }
  assert.deepEqual(pensionBalanceTargets(snapshot, plan.investments, 'BRL').map(item => item.id), ['funpresp'])
  const updated = applyPensionBalance(plan, snapshot, 'funpresp', 'BRL', bundledExchangeRates)
  const target = updated.investments.find(item => item.id === 'funpresp')
  assert.deepEqual([target.amount, target.balanceAsOf, target.statementAccount, target.balanceSource], [3227, '2026-12-02', 'funpresp:SJXX', 'statement'])
})

test('the Funpresp import records past balances rebuilt from units and purchase prices', async () => {
  const snapshot = await parse()
  // One point per payment date with a purchase price. The CAR-only day carries no point.
  assert.deepEqual(snapshot.history.map(row => [row.date, row.flow]), [['2024-12-23', 1665.4], ['2025-05-22', -26.18], ['2026-11-24', 1501.22]])
  assert.deepEqual(snapshot.history.map(row => row.amount), [1665.4, 1610.07, 3218.89])
  const plan = { investments: [{ id: 'funpresp', name: 'funpresp', assetClass: 'pension', currency: 'BRL', amount: 1000, monthlyContribution: 0, liquidity: 'restricted', returnType: 'ipca', returnValue: 0.04, balanceAsOf: '2024-06-30', balanceHistory: [{ date: '2024-06-30', amount: 1000, flow: 0 }] }] }
  const updated = applyPensionBalance(plan, snapshot, 'funpresp', 'BRL', bundledExchangeRates)
  const history = updated.investments[0].balanceHistory
  // Earlier points stay, then the document's points, closed by the current balance with no flow.
  assert.deepEqual(history.map(row => [row.date, row.amount, row.flow]), [['2024-06-30', 1000, 0], ['2024-12-23', 1665.4, 1665.4], ['2025-05-22', 1610.07, -26.18], ['2026-11-24', 3218.89, 1501.22], ['2026-12-02', 3227, 0]])
  assert.ok(history.every(row => !row.estimated))
  // Importing again on the same date is allowed only to add the history.
  const again = applyPensionBalance(updated, snapshot, 'funpresp', 'BRL', bundledExchangeRates)
  assert.deepEqual(again.investments[0].balanceHistory, history)
  assert.throws(() => applyPensionBalance(updated, { ...snapshot, history: undefined }, 'funpresp', 'BRL', bundledExchangeRates), /posterior/)
})
