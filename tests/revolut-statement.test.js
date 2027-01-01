import test from 'node:test'
import assert from 'node:assert/strict'
import { isRevolutStatement, parseRevolutStatement } from '../src/domain/revolut-statement.js'
import { parsePdfStatement } from '../src/domain/pdf-statement.js'
import { pdfTextLines, statementInspection } from '../src/domain/statement-file.js'
import { reviewStatementBatch, planStatementUpdates } from '../src/domain/statement-batch.js'
import { previewAccountBalances } from '../src/domain/statement-account-balances.js'
import { reconcileOwnTransfers } from '../src/domain/own-transfers.js'
import { statementImportBlockReason } from '../src/features/cash-flow/cash-flow.js'
import { emptyRevolutPages, revolutPages, revolutTextItems } from '../scripts/fixtures/revolut-pdf.mjs'

const toText = pages => pages.map(rows => pdfTextLines(revolutTextItems(rows))).join('\n\f\n')
const statement = toText(revolutPages())
const empty = toText(emptyRevolutPages())
const file = text => {
  const inspection = statementInspection(parsePdfStatement(text))
  return { fileName: 'revolut.pdf', inspection, mapping: inspection.suggestedMapping }
}

test('Revolut PDF becomes CHF debits and credits with account, period and balance', () => {
  assert.equal(isRevolutStatement(statement), true)
  const parsed = parsePdfStatement(statement)
  assert.equal(parsed.format, 'revolut')
  assert.equal(parsed.sourceAccount, 'LT000000000000000001')
  assert.deepEqual(parsed.period, { start: '2027-01-01', end: '2027-01-31' })
  assert.deepEqual(parsed.accountBalances, [{ currency: 'CHF', amount: 909.85 }])
  const { rows } = reviewStatementBatch([file(statement)], { defaultCurrency: 'BRL' })
  // The two equal payments come from the second page and are both kept.
  assert.deepEqual(rows.map(row => [row.item.startDate, row.item.type, row.item.amount, row.item.currency, row.item.statementDescription, row.duplicate]), [
    ['2027-01-01', 'income', 2000, 'CHF', 'Google Pay Einzahlung von *0000', false],
    ['2027-01-02', 'expense', 1166.65, 'CHF', 'Internationale Überweisung an Cliente Exemplo de Sobrenome · Gesendet von Revolut · Gebühr: 0.25 CHF · BRL 7500.00', false],
    ['2027-01-03', 'expense', 11.75, 'CHF', 'Migros', false],
    ['2027-01-03', 'expense', 11.75, 'CHF', 'Migros', false]
  ])
})

test('Revolut statement without movements still reports the account balance', () => {
  const { inspection } = file(empty)
  assert.equal(inspection.totalRows, 0)
  assert.deepEqual(inspection.period, { start: '2026-12-30', end: '2026-12-31' })
  assert.deepEqual(inspection.accountBalances, [{ currency: 'CHF', amount: 0, bank: 'revolut', sourceAccount: 'LT000000000000000001', asOfDate: '2026-12-31' }])
  // It imports nothing by itself and can share a batch with other statements.
  assert.equal(reviewStatementBatch([file(empty), file(statement)]).rows.length, 4)
  const [balance] = previewAccountBalances([...inspection.accountBalances, ...file(statement).inspection.accountBalances], [], { currency: 'CHF' })
  assert.deepEqual([balance.label, balance.amount, balance.asOfDate, balance.status], ['Conta Revolut (CHF)', 909.85, '2027-01-31', 'update'])
})

test('the review explains a statement without movements', () => {
  const review = { mappingErrors: [], selectedCount: 0, rows: [], errors: [], totalRows: 0, files: [{}] }
  assert.match(statementImportBlockReason(review), /não tem movimentos/)
})

test('incomplete or inconsistent Revolut statements are rejected', () => {
  assert.throws(() => parseRevolutStatement(statement.split('\f')[0]), /não correspondem/)
  assert.throws(() => parseRevolutStatement(statement.replace('1’166.65 CHF', '1’166.55 CHF')), /não correspondem/)
  assert.throws(() => parseRevolutStatement(statement.replace('03.01.2027', '03.02.2027')), /fora do período/)
  assert.throws(() => parseRevolutStatement(statement.replace('IBAN  LT000000000000000001', 'IBAN  LT000000000000000002')), /contas Revolut diferentes/)
})

test('pending movements without a running balance are not imported', () => {
  const pages = revolutPages()
  const end = pages[1].length - 3
  pages[1].splice(end, 0, [[11, 'Datum'], [31, 'Beschreibung'], [84, 'Geldausgang'], [104, 'Geldeingang']], [[11, '31.01.2027'], [31, 'Loja Pendente'], [84, '5.00 CHF']])
  assert.equal(reviewStatementBatch([file(toText(pages))]).rows.length, 4)
})

test('reimporting the same Revolut statement updates instead of duplicating', () => {
  const first = planStatementUpdates([], reviewStatementBatch([file(statement)]).rows.map(row => row.item))
  const again = reviewStatementBatch([file(statement)], { existingItems: first.items })
  assert.equal(again.rows.every(row => row.updateTargetId), true)
})

test('a transfer to an own account in Brazil matches the amount received in BRL', () => {
  const out = { ...reviewStatementBatch([file(statement)]).rows[1].item, transferDecision: 'own' }
  const received = { type: 'income', amount: 7500, currency: 'BRL', startDate: '2027-01-02', recordKind: 'actual', description: 'Pix recebido', statementAccount: 'BB:1:2', statementImportKey: 'pix' }
  const [matched] = reconcileOwnTransfers([out, received], ['LT000000000000000001', 'BB:1:2'])
  assert.deepEqual(matched.transferMatch, { counterpart: 'pix', fee: 0.25 })
})
