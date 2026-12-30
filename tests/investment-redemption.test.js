import test from 'node:test'
import assert from 'node:assert/strict'

const storage = new Map()
globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) }
const { previewRedemption, registerRedemption, removeClosedInvestment, resetState, setCurrency, state, undoRedemption, updateCashFlow, updatePlan, upsertInvestment } = await import('../src/app/state.js')
const { redeemInvestment } = await import('../src/domain/investment-redemption.js')
const { investmentsWithClosed, portfolioBalanceHistory } = await import('../src/domain/portfolio-balance-history.js')
const { sanitizePlan } = await import('../src/app/state-storage.js')
const { recomputeInvestmentMovements } = await import('../src/domain/statement-investment-movements.js')
const { renderInvestments } = await import('../src/features/investments/investments.js')

const rates = { date: '2026-08-01', rates: { EUR: 1, BRL: 5, CHF: 1, USD: 1 } }
const cdb = { id: 'cdb', name: 'CDB', assetClass: 'fixed-income', liquidity: 'available', amount: 50000, monthlyContribution: 500, returnType: 'default', currency: 'BRL', balanceAsOf: '2026-06-30', balanceHistory: [{ date: '2026-01-01', amount: 48000, flow: 0 }, { date: '2026-06-30', amount: 50000, flow: 0 }] }
const conta = { id: 'conta', name: 'Conta', assetClass: 'cash', liquidity: 'available', amount: 10000, monthlyContribution: 0, returnType: 'default', currency: 'BRL', balanceAsOf: '2026-06-30' }
const options = { currency: 'BRL', exchangeRates: rates, today: '2026-12-30', createId: () => 'nova' }
const redeem = (input, rows = [cdb, conta], extra = {}) => redeemInvestment({ investments: structuredClone(rows) }, { id: 'cdb', date: '2026-08-01', destination: 'conta', ...input }, { ...options, ...extra })
const byId = (result, id) => result.investments.find(item => item.id === id)

test('resgate parcial move o valor e mantém o patrimônio', () => {
  const result = redeem({ amount: 20000 })
  assert.equal(byId(result, 'cdb').amount, 30000)
  assert.equal(byId(result, 'conta').amount, 30000)
  assert.equal(byId(result, 'cdb').monthlyContribution, 500)
  assert.equal(result.summary.totalAfter, 60000)
  assert.deepEqual(result.closedInvestments, [])
})

test('imposto reduz só o patrimônio e não vira rendimento negativo', () => {
  const result = redeem({ amount: 20000, received: 19000 }, [{ ...cdb, monthlyContribution: 0 }, conta])
  assert.equal(result.summary.cost, 1000)
  assert.equal(result.summary.totalAfter, 59000)
  assert.deepEqual(byId(result, 'cdb').balanceHistory.at(-1), { date: '2026-08-01', amount: 30000, flow: -20000, transfer: -20000 })
  const row = portfolioBalanceHistory(result.investments, options).rows.at(-1)
  assert.equal(row.amount, 59000)
  assert.equal(row.flow, -1000)
})

test('resgate total encerra, preserva o histórico e trata o aporte', () => {
  const stopped = redeem({ amount: 50000 })
  assert.equal(byId(stopped, 'cdb'), undefined)
  assert.equal(byId(stopped, 'conta').amount, 60000)
  assert.equal(stopped.summary.contribution, 'stopped')
  assert.equal(byId(stopped, 'conta').monthlyContribution, 0)
  assert.equal(stopped.closedInvestments[0].closedAmount, 50000)
  assert.equal(byId(redeem({ amount: 50000, contribution: 'move' }), 'conta').monthlyContribution, 500)
  const history = portfolioBalanceHistory(investmentsWithClosed(stopped), options)
  assert.equal(history.series[0].balance, 48000)
  assert.equal(history.series.at(-1).balance, 60000)
  assert.equal(history.count, 1)
})

test('rendimento até o dia entra pelo saldo informado', () => {
  assert.throws(() => redeem({ amount: 51000 }), /maior que o saldo/)
  const result = redeem({ amount: 51000, balance: 51000 })
  assert.equal(result.summary.closes, true)
  assert.equal(byId(result, 'conta').amount, 61000)
})

test('destino com saldo posterior pede resposta e não conta duas vezes', () => {
  const later = [cdb, { ...conta, balanceAsOf: '2026-09-01' }]
  assert.throws(() => redeem({ amount: 1000 }, later), /já inclui/)
  assert.equal(byId(redeem({ amount: 1000, included: 'yes' }, later), 'conta').amount, 10000)
  const added = byId(redeem({ amount: 1000, included: 'no' }, later), 'conta')
  assert.equal(added.amount, 11000)
  assert.equal(added.balanceAsOf, '2026-09-01')
})

test('nova conta, saída da Carteira e moeda diferente', () => {
  const created = byId(redeem({ amount: 5000, destination: 'new', accountName: 'Banco X' }), 'nova')
  assert.deepEqual([created.name, created.amount, created.assetClass, created.liquidity], ['Banco X', 5000, 'cash', 'available'])
  assert.equal(redeem({ amount: 5000, destination: 'out' }).summary.totalAfter, 55000)
  const chf = { ...conta, currency: 'CHF', nativeAmount: 100, amount: 500 }
  assert.equal(byId(redeem({ amount: 5000 }, [cdb, chf]), 'conta').nativeAmount, 1100)
  assert.equal(byId(redeem({ amount: 5000, received: 990 }, [cdb, chf]), 'conta').nativeAmount, 1090)
})

test('dois resgates no mesmo dia somam a saída', () => {
  const first = redeem({ amount: 10000 }, [{ ...cdb, monthlyContribution: 0 }, conta])
  const second = redeem({ amount: 5000, included: 'no' }, first.investments)
  assert.deepEqual(byId(second, 'cdb').balanceHistory.at(-1), { date: '2026-08-01', amount: 35000, flow: -15000, transfer: -15000 })
  assert.equal(byId(second, 'conta').amount, 25000)
})

test('o recálculo por extrato parte do saldo depois do resgate', () => {
  const result = redeem({ amount: 20000 })
  const move = (startDate, amount) => ({ statementInternalTransfer: true, statementInvestmentId: 'cdb', type: 'income', currency: 'BRL', startDate, amount })
  const next = recomputeInvestmentMovements(result.investments, [move('2026-08-01', 20000), move('2026-09-01', 1000)], options)
  assert.equal(next.investments.find(item => item.id === 'cdb').amount, 29000)
})

test('entradas inválidas são recusadas', () => {
  assert.throws(() => redeem({ amount: 0 }), /maior que zero/)
  assert.throws(() => redeem({ amount: 100, destination: '' }), /para onde/)
  assert.throws(() => redeem({ amount: 100, destination: 'cdb' }), /para onde/)
  assert.throws(() => redeem({ amount: 100, date: '2026-05-01' }), /Um resgate anterior/)
  assert.throws(() => redeem({ amount: 100, date: '2027-01-01' }), /até hoje/)
  assert.throws(() => redeem({ amount: 100, received: 101 }), /não pode ser maior/)
  const items = [{ pensionInvestmentId: 'cdb', type: 'expense', frequency: 'monthly', amount: 1, currency: 'BRL' }]
  assert.throws(() => redeem({ amount: 50000 }, undefined, { items }), /Desvincule/)
  assert.equal(redeem({ amount: 100 }, undefined, { items }).summary.closes, false)
})

test('estado: prévia não grava, resgate persiste, desfazer restaura e a moeda pode mudar', () => {
  resetState()
  updateCashFlow({ items: [] })
  updatePlan({ investments: [] })
  upsertInvestment({ ...cdb, balanceHistory: undefined })
  upsertInvestment(conta)
  const input = { id: 'cdb', amount: 50000, date: '2026-08-01', destination: 'conta' }
  assert.equal(previewRedemption(input).totalAfter, 60000)
  assert.equal(state.plan.investments.length, 2)
  registerRedemption(input)
  assert.equal(state.plan.currentAssets, 60000)
  assert.equal(sanitizePlan(JSON.parse(JSON.stringify(state.plan))).closedInvestments[0].name, 'CDB')
  const html = renderInvestments()
  assert.match(html, /Investimentos encerrados \(1\)/)
  assert.match(html, /data-redeem-investment="conta"/)
  undoRedemption()
  assert.equal(state.plan.investments.length, 2)
  assert.equal(state.plan.closedInvestments, undefined)
  assert.throws(() => undoRedemption(), /mudou/)
  registerRedemption(input)
  setCurrency('CHF')
  assert.equal(state.plan.closedInvestments[0].currency, 'BRL')
  assert.throws(() => undoRedemption(), /mudou/)
  removeClosedInvestment('cdb')
  assert.deepEqual(state.plan.closedInvestments, [])
})
