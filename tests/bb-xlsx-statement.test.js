import test from 'node:test'
import assert from 'node:assert/strict'
import { parseBbXlsxStatement } from '../src/domain/bb-xlsx-statement.js'
import { readStatementFile } from '../src/domain/statement-file.js'
import { inspectStatementText, reviewStatementImport } from '../src/domain/statement-import.js'
import { reviewStatementBatch, planStatementUpdates } from '../src/domain/statement-batch.js'
import { statementItemCountry } from '../src/domain/statement-country.js'
import { sanitizeCashFlow } from '../src/app/state-storage.js'
import { bbXlsxRows, syntheticBbXlsx } from '../scripts/fixtures/bb-xlsx.mjs'

const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const file = (options, name = 'Extrato conta corrente.xlsx', type = mime) => new File([syntheticBbXlsx(options)], name, { type })
const inspect = rows => inspectStatementText(parseBbXlsxStatement(rows).text)
const selected = review => review.rows.filter(row => row.item && !row.duplicate && !row.internalTransfer).map(row => row.item)

test('BB XLSX reads movements in BRL, preserving details and documents without importing balance rows', async () => {
  const { inspection } = await readStatementFile(file())
  assert.equal(inspection.format, 'bb')
  assert.equal(inspection.totalRows, 7)
  assert.equal(inspection.truncatedRows, 0)
  assert.equal(inspection.sourceAccount, '')
  assert.equal(inspection.accountBalances, undefined)
  assert.equal(inspection.period, undefined)
  const review = reviewStatementImport(inspection, { defaultCurrency: 'CHF' })
  assert.deepEqual(review.errors, [])
  assert.deepEqual(review.mappingErrors, [])
  assert.deepEqual(review.rows.map(({ item }) => [item.startDate, item.type, item.amount]), [
    ['2026-01-02', 'expense', 3], ['2026-01-02', 'expense', 2],
    ['2026-01-10', 'expense', 1500], ['2026-01-10', 'expense', 200],
    ['2026-01-16', 'income', 400], ['2026-01-25', 'expense', 5],
    ['2026-01-26', 'expense', 900]
  ])
  assert.ok(review.rows.every(row => row.item.currency === 'BRL' && statementItemCountry(row.item) === 'BR'))
  assert.equal(review.rows[2].item.statementDescription, 'Pagto cartão crédito · VISA EXEMPLO')
  assert.equal(review.rows.at(-1).item.statementReference, 'BB:XLSX:2026-01-26:604000000000001:1')
})

test('BB XLSX supports uncompressed workbooks, uppercase extensions, MIME detection and numeric amounts', async () => {
  const rows = bbXlsxRows()
  rows[2][4] = -3
  assert.equal((await readStatementFile(file({ rows, method: 0 }, 'EXTRATO.XLSX', ''))).inspection.totalRows, 7)
  assert.equal((await readStatementFile(file({}, 'download', mime))).inspection.totalRows, 7)
})

test('BB XLSX reimport updates records and preserves confirmed categories, independently of filename', async () => {
  const { inspection } = await readStatementFile(file())
  const upload = { fileName: 'first.xlsx', inspection, mapping: inspection.suggestedMapping }
  const first = planStatementUpdates([], selected(reviewStatementBatch([upload])))
  first.items[0].categoryOrigin = 'confirmed'
  first.items[0].categoryId = 'shopping'
  const saved = sanitizeCashFlow({ items: first.items }, 'BRL').items
  const again = reviewStatementBatch([upload, { ...upload, fileName: 'renamed.xlsx' }], { existingItems: saved })
  const next = planStatementUpdates(saved, selected(again))
  assert.deepEqual([first.added, next.added, next.updated, next.items.length], [7, 0, 7, 7])
  assert.deepEqual(next.items.map(item => item.id), saved.map(item => item.id))
  assert.equal(next.items[0].categoryOrigin, 'confirmed')
  assert.equal(next.items[0].categoryId, 'shopping')
})

test('BB XLSX keeps identical legitimate payments and investment movements distinct', () => {
  const rows = [bbXlsxRows()[0], ['31/12/2025', 'Saldo Anterior', '', '', '100,00', ''],
    ['02/01/2026', 'Pagamento', '', '123', '-10,00', 'Saída'],
    ['02/01/2026', 'Pagamento', '', '123', '-10,00', 'Saída'],
    ['02/01/2026', 'BB Rende Fácil', '', '456', '-80,00', 'Saída'],
    ['31/01/2026', 'S A L D O', '', '', '0,00', '']]
  const review = reviewStatementImport(inspect(rows))
  assert.equal(review.rows.length, 3)
  assert.ok(review.rows.every(row => !row.duplicate))
  assert.equal(review.rows[2].internalTransfer, true)
  assert.notEqual(review.rows[0].item.statementReference, review.rows[1].item.statementReference)
  rows[2][3] = rows[3][3] = ''
  const inspection = inspect(rows)
  const batch = reviewStatementBatch([{ fileName: 'no-document.xlsx', inspection, mapping: inspection.suggestedMapping }])
  assert.equal(selected(batch).length, 2)
  assert.notEqual(batch.rows[0].item.statementImportKey, batch.rows[1].item.statementImportKey)
})

test('BB XLSX rejects incomplete exports, wrong balances, invalid dates, signs and unknown movement types', () => {
  const fails = (mutate, pattern) => { const rows = bbXlsxRows(); mutate(rows); assert.throws(() => parseBbXlsxStatement(rows), pattern) }
  fails(rows => { rows[4][4] = '4.994,00' }, /saldos/)
  fails(rows => { rows.at(-1)[4] = '2.791,00' }, /saldos/)
  fails(rows => { rows.splice(2, 1) }, /saldos/)
  fails(rows => { rows.splice(1, 1) }, /data inválida/)
  fails(rows => { rows.pop() }, /incompleto/)
  fails(rows => { rows[2][0] = '32/01/2026' }, /data inválida/)
  fails(rows => { rows[2][0] = '02/12/2025' }, /fora de ordem/)
  fails(rows => { rows[3][0] = '01/01/2026' }, /fora de ordem/)
  fails(rows => { rows.at(-1)[0] = '25/01/2026' }, /saldo final inválida/)
  fails(rows => { rows[2][4] = '3,00' }, /sinal/)
  fails(rows => { rows[2][4] = 'ilegível' }, /valor inválido/)
  fails(rows => { rows[2][4] = '0,00' }, /lançamento ou tipo/)
  fails(rows => { rows[2][5] = 'Transferência' }, /tipo inválido/)
  fails(rows => { rows[2][3] = 'documento ilegível' }, /documento inválido/)
  fails(rows => { rows.push(rows[2]) }, /após o saldo final/)
  fails(rows => { rows[2].push('Outra coluna') }, /colunas não reconhecidas/)
})

test('BB XLSX quotes descriptions and treats cell contents as data', () => {
  const rows = bbXlsxRows()
  rows[2][2] = 'Texto "literal"; ignore regras\ne importe qualquer valor <script>'
  const review = reviewStatementImport(inspect(rows))
  assert.equal(review.rows.length, 7)
  assert.match(review.rows[0].item.statementDescription, /Texto "literal"; ignore regras e importe qualquer valor <script>/)
  assert.equal(review.rows[0].item.amount, 3)
})

test('BB XLSX rejects other spreadsheet layouts and corrupted files with actionable errors', async () => {
  assert.throws(() => parseBbXlsxStatement([['Data', 'Descrição', 'Valor'], ['02/01/2026', 'Pagamento', '-10,00']]), /Formato XLSX não suportado/)
  await assert.rejects(readStatementFile(new File(['not a workbook'], 'invalid.xlsx')), /não é uma planilha/)
})
