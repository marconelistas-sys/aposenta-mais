import test from 'node:test'
import assert from 'node:assert/strict'
import { createExportableState } from '../src/app/state-storage.js'
import { buildFinancialReport } from '../src/domain/financial-report.js'
import { spendingLimitForState, spendingLimitSettings } from '../src/domain/spending-limit.js'
import { categoryById } from '../src/data/cash-flow-categories.js'

const today = new Date('2026-11-03T12:00:00Z')
const type = categoryId => categoryById(categoryId).type
const planned = (categoryId, amount, extra = {}) => ({ id: `p-${categoryId}`, description: categoryId, type: type(categoryId), categoryId, amount, currency: 'BRL', frequency: 'monthly', startDate: '2026-01-01', recordKind: 'planned', ...extra })
const actual = (categoryId, amount, date = '2026-10-10') => ({ id: `a-${categoryId}-${date}`, description: categoryId, type: type(categoryId), categoryId, amount, currency: 'BRL', recordKind: 'actual', startDate: date })
const fixture = (items, { pensionMode = 'external', referenceMonth = '2026-10', consortia = [] } = {}) => createExportableState({
  currency: 'BRL', isDemo: false,
  plan: { currentAge: 40, retirementAge: 65, targetAge: 90, currentAssets: 0, monthlyContribution: 0, annualRealReturn: 0.03, annualInflation: 0.03, horizonReferenceMonth: '2026-11', retirementMonth: '2051-11', investments: [], finappMethod: { openingConfirmed: true, pensionMode } },
  cashFlow: { referenceMonth, retirementMonth: '2051-11', items, commitments: [], annualGoals: [], consortia }
})
const analyze = (items, options = {}) => spendingLimitForState(fixture(items, options), { today: options.today || today })
const at = housing => analyze([actual('salary', 10000), actual('housing', housing)])
const example = () => [planned('salary', 10000), planned('housing', 5000), planned('leisure', 1600), actual('salary', 9000), actual('housing', 4800), actual('leisure', 2200), actual('shopping', 300)]

test('limite de 65% e faixa "perto" a partir de 60%, com fronteiras em centavos', () => {
  assert.deepEqual(spendingLimitSettings, { limit: 0.65, near: 0.6 })
  assert.deepEqual([5999.99, 6000, 6500, 6500.01, 10000, 10000.01].map(value => at(value).status), ['within', 'near', 'near', 'above', 'above', 'over-income'])
  assert.equal(at(6500.01).excess, 0.01)
  assert.equal(at(5000).excess, -1500)
})

test('o excesso fecha com as três partes, e os gastos fecham com as categorias', () => {
  const result = analyze(example())
  assert.equal(result.excess, 1450)
  assert.deepEqual(result.parts, { plan: 100, spending: 700, income: 650 })
  assert.deepEqual(result.over.map(row => [row.categoryId, row.excess, row.unplanned, row.enough]), [['leisure', 600, false, false], ['shopping', 300, true, false]])
  assert.deepEqual(result.below, { count: 1, amount: -200 })
  assert.ok(Math.abs(result.usageIfOverReturned - 6400 / 9000) < 1e-9)
})

test('partes negativas mantêm o sinal e a soma', () => {
  const result = analyze([planned('salary', 10000), planned('housing', 5000), actual('salary', 11000), actual('housing', 7500)])
  assert.deepEqual(result.parts, { plan: -1500, spending: 2500, income: -650 })
  assert.equal(result.excess, 350)
})

test('uma categoria só basta quando o desvio cobre todo o excesso, ao centavo', () => {
  const enough = plan => analyze([planned('salary', 10000), planned('housing', plan), actual('salary', 10000), actual('housing', 7000)]).over[0].enough
  assert.equal(enough(6500), true)
  assert.equal(enough(6500.01), false)
})

test('previdência fica fora nos dois modos', () => {
  for (const pensionMode of ['external', 'cash-funded']) {
    const result = analyze([...example(), planned('private-pension', 500), actual('private-pension', 900)], { pensionMode })
    assert.equal(result.consumption, 7300, pensionMode)
    assert.ok(![...result.over, ...result.largest].some(row => row.categoryId === 'private-pension'), pensionMode)
    assert.equal(result.parts.spending, 700, pensionMode)
  }
})

test('parcelas de dívida contam como despesa', () => {
  const result = analyze([actual('salary', 10000), actual('housing', 5000), actual('debt', 2000)])
  assert.equal(result.consumption, 7000)
  assert.equal(result.debt, 2000)
  assert.equal(result.status, 'above')
})

test('sem receita: indisponível, sem razão nem divisão', () => {
  const result = analyze([planned('housing', 1000)])
  assert.equal(result.status, 'unavailable')
  assert.equal(result.usage, null)
  assert.equal(result.parts, null)
})

test('só planejado: usa o plano e lista os maiores gastos, sem falar em desvio', () => {
  const result = analyze([planned('salary', 10000), planned('housing', 5000), planned('leisure', 2000)])
  assert.equal(result.basis, 'planned')
  assert.equal(result.status, 'above')
  assert.equal(result.parts, null)
  assert.deepEqual(result.over, [])
  assert.deepEqual(result.largest.map(row => [row.categoryId, row.share]), [['housing', 0.5], ['leisure', 0.2]])
})

test('realizado sem planejado de receita ou de despesa: não divide o excesso', () => {
  const records = [actual('salary', 10000), actual('housing', 7000)]
  for (const items of [records, [...records, planned('salary', 10000)], [...records, planned('housing', 7000)]]) {
    const result = analyze(items)
    assert.equal(result.status, 'above')
    assert.equal(result.parts, null)
    assert.deepEqual(result.over, [])
    assert.equal(result.largest[0].categoryId, 'housing')
  }
})

test('mês em andamento só quando entra na base realizada', () => {
  assert.equal(analyze(example(), { today: new Date('2026-10-15T12:00:00Z') }).currentMonth, '2026-10')
  assert.equal(analyze(example()).currentMonth, null)
})

test('uso mais taxa de poupança dá 100%, e o relatório usa a mesma conta do aviso', () => {
  const state = fixture(example())
  const report = buildFinancialReport(state, { today, goals: null })
  assert.ok(Math.abs(report.spendingLimit.usage + report.cashFlow.savingsRate - 1) < 1e-9)
  assert.deepEqual(spendingLimitForState(state, { today }), report.spendingLimit)
})

test('parcela de consórcio conta inteira como despesa', () => {
  const contract = { id: 'contract', name: 'Consórcio', currency: 'BRL', referenceMonth: '2026-01', stage: 'pending', useType: 'asset', credit: 100000, principal: 80000, months: 80, administration: 0, reserve: 0, insurance: 0, annualAdjustment: 0, ownBid: 0, embeddedBid: 0, purchaseValue: 0, assetReturn: 0, creditReturn: 0, awardMonth: null, earlyMonth: null, lateMonth: null, useMonth: null }
  const result = analyze([planned('salary', 10000), planned('housing', 1000)], { consortia: [contract] })
  assert.ok(result.debt > 0)
  assert.equal(result.consumption, 10000 + result.debt)
  assert.ok(result.largest.some(row => row.categoryId === 'consortium'))
})
