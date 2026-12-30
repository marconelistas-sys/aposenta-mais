import test from 'node:test'
import assert from 'node:assert/strict'

const storage = new Map()
globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) }
const { registerRedemption, resetState, setCurrency, state, updateCashFlow, updatePlan, upsertStatementItems } = await import('../src/app/state.js')
const { balanceFallWarnings, bbListsInvestments, missingInvestments, previewInvestmentBalances } = await import('../src/domain/statement-investment-balances.js')
const { autoSelectsMovement, matchesRegisteredRedemption } = await import('../src/domain/statement-investment-movements.js')
const { calculatedReturn } = await import('../src/domain/calculated-return.js')
const { renderStatementInvestmentReview } = await import('../src/shared/statement-investment-review.js')

const account = 'BB:1234-5:6789-0'
const cdb = (patch = {}) => ({ id: 'cdb', name: 'BB CDB DI', assetClass: 'fixed-income', liquidity: 'available', amount: 50000, monthlyContribution: 0, returnType: 'default', currency: 'BRL', balanceAsOf: '2026-06-30', statementAccount: account, statementInvestmentName: 'BB CDB DI', balanceSource: 'statement', balanceHistory: [{ date: '2026-06-30', amount: 50000, flow: 0 }], ...patch })
const snapshot = (asOfDate, amount, name = 'BB CDB DI') => ({ name, sourceAccount: account, currency: 'BRL', asOfDate, amount })
const movement = (startDate, amount, type = 'income') => ({ type, categoryId: type === 'income' ? 'other-income' : 'other-expense', description: 'Resgate BB CDB DI', statementDescription: 'Resgate BB CDB DI', amount, currency: 'BRL', frequency: 'occasional', startDate, recordKind: 'actual', source: 'txt', imported: true, statementInternalTransfer: true, statementInvestmentTarget: 'cdb', statementImportKey: `key-${startDate}-${amount}` })
const reset = (...investments) => {
  resetState(); setCurrency('BRL')
  updateCashFlow({ items: [], annualGoals: [], commitments: [], consortia: [] })
  updatePlan({ investments: investments.length ? investments : [cdb()], closedInvestments: undefined })
}
const status = (rows, allowUndated = true) => previewInvestmentBalances(rows, state.plan.investments, { currency: 'BRL', exchangeRates: state.exchangeRates, allowUndated }).rows.map(row => [row.status, Boolean(row.confirm)])
const missing = (snapshots, asOfDate = '2026-11-30') => missingInvestments([{ sourceAccount: account, asOfDate }], snapshots, state.plan.investments, { currency: 'BRL', exchangeRates: state.exchangeRates })

test('só movimentos de um investimento com saldo datado vêm marcados', () => {
  assert.equal(autoSelectsMovement(movement('2026-07-10', 100), cdb()), true)
  assert.equal(autoSelectsMovement(movement('2026-06-30', 100), cdb()), false)
  assert.equal(autoSelectsMovement(movement('2026-07-10', 100), cdb({ balanceAsOf: undefined })), false)
  assert.equal(autoSelectsMovement(movement('2026-07-10', 100), undefined), false)
})

test('um resgate registrado à mão não volta marcado pelo extrato', () => {
  reset()
  registerRedemption({ id: 'cdb', amount: 10000, date: '2026-07-10', destination: 'out' })
  const investment = state.plan.investments[0]
  assert.equal(matchesRegisteredRedemption(movement('2026-07-12', 9200), investment), true)
  assert.equal(autoSelectsMovement(movement('2026-07-12', 9200), investment), false)
  assert.equal(autoSelectsMovement(movement('2026-07-30', 9200), investment), true)
  assert.equal(autoSelectsMovement(movement('2026-07-12', 500), investment), true)
})

test('queda sem resgate importado gera aviso; explicada, não', () => {
  const row = { key: 'a', selected: true, investmentId: 'cdb', currency: 'BRL', previousDate: '2026-06-30', previousAmount: 50000, asOfDate: '2026-12-15', amount: 45000 }
  const item = patch => ({ type: 'income', amount: 5500, currency: 'BRL', date: '2026-08-10', investmentId: 'cdb', selected: true, ...patch })
  assert.equal(balanceFallWarnings([row], [item()]).size, 0)
  assert.deepEqual(balanceFallWarnings([row], [item({ selected: false })]).get('a'), { unexplained: 5000, pending: 1 })
  assert.equal(balanceFallWarnings([row], [item({ selected: true, investmentId: '' })]).get('a').pending, 1)
  assert.equal(balanceFallWarnings([row], []).get('a').pending, 0)
  assert.equal(balanceFallWarnings([{ ...row, amount: 49000 }], []).size, 0)
  assert.equal(balanceFallWarnings([{ ...row, selected: false }], []).size, 0)
})

test('importar o resgate depois corrige o rendimento já gravado', () => {
  reset()
  upsertStatementItems([], { investmentBalances: [snapshot('2026-12-15', 45000)] })
  assert.ok(calculatedReturn(state.plan.investments[0].balanceHistory).nominal < -0.1)
  assert.equal(autoSelectsMovement(movement('2026-08-10', 5500), state.plan.investments[0]), true)
  upsertStatementItems([movement('2026-08-10', 5500)])
  assert.equal(state.plan.investments[0].amount, 45000)
  assert.equal(state.plan.investments[0].balanceHistory.at(-1).flow, -5500)
  assert.ok(calculatedReturn(state.plan.investments[0].balanceHistory).nominal > 0)
})

test('na mesma data o extrato vence o saldo calculado e pergunta sobre o informado', () => {
  reset()
  upsertStatementItems([movement('2026-11-30', 10000)])
  assert.equal(state.plan.investments[0].amount, 40000)
  assert.deepEqual(status([snapshot('2026-11-30', 40700)]), [['update', false]])
  upsertStatementItems([], { investmentBalances: [snapshot('2026-11-30', 40700)] })
  assert.equal(state.plan.investments[0].amount, 40700)
  assert.equal(state.plan.investments[0].balanceHistory.at(-1).flow, -10000)
  assert.deepEqual(status([snapshot('2026-11-30', 40700)]), [['older', false]])
  assert.deepEqual(status([snapshot('2026-11-30', 41000)]), [['update', true]])
  assert.deepEqual(status([snapshot('2026-11-30', 41000)], false), [['older', false]])
  assert.deepEqual(status([snapshot('2026-10-31', 41000)]), [['older', false]])
})

test('reconhece quando o extrato lista as aplicações', () => {
  assert.equal(bbListsInvestments('x\nAplicações Financeiras\nBB CDB DI 10,00'), true)
  assert.equal(bbListsInvestments('Total Aplicações Financeiras      0,00'), true)
  assert.equal(bbListsInvestments('Total Aplicações Financeiras  2.500,00'), false)
  assert.equal(bbListsInvestments('Saldo 0,00'), false)
})

test('aplicação ausente do extrato mais novo é perguntada, nunca presumida', () => {
  reset(cdb(), cdb({ id: 'facil', name: 'BB Rende Fácil', statementInvestmentName: 'BB RENDE FACIL', amount: 1000 }), cdb({ id: 'manual', name: 'Tesouro', statementAccount: undefined, statementInvestmentName: undefined }))
  assert.deepEqual(missing([snapshot('2026-11-30', 900, 'BB RENDE FACIL')]).map(row => [row.investmentId, row.unclear]), [['cdb', false]])
  assert.equal(missing([snapshot('2026-11-30', 900, 'BB RENDE FACIL'), snapshot('2026-11-30', 10, 'LCA NOVA')])[0].unclear, true)
  assert.deepEqual(missing([], '2026-06-30'), [])
  assert.deepEqual(missingInvestments([], [], state.plan.investments, { currency: 'BRL', exchangeRates: state.exchangeRates }), [])
  const html = renderStatementInvestmentReview([], { valuesHidden: true }, { missing: missing([snapshot('2026-11-30', 900, 'BB RENDE FACIL')]) })
  assert.match(html, /BB CDB DI foi encerrada/)
  assert.doesNotMatch(html, /50\.000|checked/)
})

test('encerrar pelo extrato zera, guarda o histórico e não vira prejuízo', () => {
  reset()
  assert.equal(upsertStatementItems([], { closedInvestments: missing([]) }).investmentClosed, 1)
  assert.deepEqual(state.plan.investments, [])
  assert.equal(state.plan.currentAssets, 0)
  assert.deepEqual(state.plan.closedInvestments[0].balanceHistory.at(-1), { date: '2026-11-30', amount: 0, flow: -50000, transfer: -50000 })
  reset()
  const rows = missing([])
  upsertStatementItems([movement('2026-10-01', 50800)], { closedInvestments: rows })
  assert.deepEqual(state.plan.closedInvestments[0].balanceHistory.at(-1), { date: '2026-11-30', amount: 0, flow: -50800 })
  assert.equal(state.plan.closedInvestments[0].closedAmount, 50000)
  assert.throws(() => upsertStatementItems([], { closedInvestments: rows }), /não existe mais/)
})
