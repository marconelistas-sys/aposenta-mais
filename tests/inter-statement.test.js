import test from 'node:test'
import assert from 'node:assert/strict'
import { isInterStatement, parseInterStatement } from '../src/domain/inter-statement.js'
import { readStatementFile } from '../src/domain/statement-file.js'
import { reviewStatementBatch } from '../src/domain/statement-batch.js'
import { previewAccountBalances } from '../src/domain/statement-account-balances.js'
import { syntheticInterCsv } from '../scripts/fixtures/inter-csv.mjs'

const statement = syntheticInterCsv()

const csv = (text = statement, encode = value => new TextEncoder().encode(value)) => new File([encode(text)], 'Extrato.csv', { type: 'text/csv' })
const latin1 = text => Uint8Array.from(text, character => character.charCodeAt(0))
const batch = async (text = statement, options = {}) => {
  const { inspection } = await readStatementFile(csv(text))
  return reviewStatementBatch([{ fileName: 'Extrato.csv', inspection, mapping: inspection.suggestedMapping }], { defaultCurrency: 'CHF', ...options })
}

test('Banco Inter CSV becomes BRL movements in date order, with account, period and closing balance', async () => {
  assert.equal(isInterStatement(statement), true)
  const { inspection } = await readStatementFile(csv())
  assert.equal(inspection.format, 'inter')
  assert.equal(inspection.sourceAccount, 'Inter:123456789')
  assert.deepEqual(inspection.period, { start: '2026-11-01', end: '2026-11-30' })
  // The last running balance, not the header Saldo.
  assert.deepEqual(inspection.accountBalances, [{ currency: 'BRL', amount: 1033, bank: 'inter', sourceAccount: 'Inter:123456789', asOfDate: '2026-11-30' }])
  const { rows } = await batch()
  assert.ok(rows.every(row => row.item.currency === 'BRL' && !row.error && !row.duplicate))
  assert.deepEqual(rows.map(row => [row.item.startDate, row.item.type, row.item.amount]), [
    ['2026-11-04', 'income', 655.1],
    ['2026-11-06', 'expense', 70],
    ['2026-11-06', 'expense', 70],
    ['2026-11-23', 'expense', 940],
    ['2026-11-23', 'income', 1500],
    ['2026-11-30', 'expense', 16.6],
    ['2026-11-30', 'expense', 25.5]
  ])
  assert.equal(rows[1].item.description, 'Feira Exemplo · Pix enviado')
  // Card purchases: fixed-width merchant name and city are split.
  assert.equal(rows[5].item.description, 'Posto Exemplo · Belo Horizont · Compra no débito')
  assert.equal(rows[6].item.description, 'Padaria Exemplo · Cidade Teste · Compra no débito')
  // Two equal Pix on the same day are distinct movements.
  assert.notEqual(rows[1].item.statementReference, rows[2].item.statementReference)
})

test('reimporting the Inter CSV updates the same movements and proposes the account balance', async () => {
  const first = await batch()
  const existing = first.rows.map((row, index) => ({ ...row.item, id: `item-${index}`, recordKind: 'actual', imported: true }))
  const again = await batch(statement, { existingItems: existing })
  assert.ok(again.rows.every(row => row.updateTargetId && !row.duplicate))
  const { inspection } = await readStatementFile(csv())
  const [balance] = previewAccountBalances(inspection.accountBalances, [], { currency: 'CHF' })
  assert.deepEqual([balance.label, balance.amount, balance.status, balance.target], ['Conta Inter (BRL)', 1033, 'update', 'new'])
})

test('Inter CSV exported in Windows-1252 is read', async () => {
  const { inspection } = await readStatementFile(csv(statement, latin1))
  assert.equal(inspection.format, 'inter')
  assert.equal(inspection.totalRows, 7)
  assert.match(inspection.rows.at(-1).cells[1], /Compra no débito/)
})

test('Inter CSV is rejected when balances do not add up, a row is missing or out of period', () => {
  assert.throws(() => parseInterStatement(statement.replace('-940,00', '-941,00')), /saldos/)
  assert.throws(() => parseInterStatement(statement.replace(/\r\n06\/11\/2026;Pix enviado ;Feira Exemplo;-70,00;515,10/, '')), /saldos/)
  assert.throws(() => parseInterStatement(statement.replace('04/11/2026', '04/12/2026')), /fora do período/)
  assert.throws(() => parseInterStatement(statement.replace('-25,50', 'abc')), /linha 7/)
  assert.throws(() => parseInterStatement(statement.replace('Conta ;123456789', 'Conta ;')), /Conta ausente/)
})

test('generic CSV is not taken for an Inter statement', async () => {
  const generic = 'data;descricao;valor\n2026-11-04;Mercado;-10,00'
  assert.equal(isInterStatement(generic), false)
  const { inspection } = await readStatementFile(csv(generic))
  assert.equal(inspection.format, undefined)
  assert.equal(inspection.totalRows, 1)
})
