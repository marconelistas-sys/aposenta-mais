import test from 'node:test'
import assert from 'node:assert/strict'
import { buildBudgetPlannedBalance } from '../src/domain/budget-planned-balance.js'
import { defaultCashFlow } from '../src/data/mock-cash-flow.js'

const item = (id, amount, patch = {}) => ({ id, description: id, categoryId: 'groceries', type: 'expense', currency: 'BRL', amount, country: 'BR', frequency: 'monthly', recordKind: 'planned', ...patch })
const income = (amount, patch = {}) => item('salary', amount, { type: 'income', categoryId: 'salary', ...patch })
const actual = (id, amount, patch = {}) => item(id, amount, { recordKind: 'actual', frequency: 'occasional', startDate: '2026-08-04', ...patch })
function fixture(items = []) {
  return {
    currency: 'BRL', valuesHidden: false, customCategories: [],
    exchangeRates: { date: '2026-08-01', rates: { EUR: 1, BRL: 5, CHF: 1, USD: 1 } },
    plan: { monthlyContribution: 750, finappMethod: { pensionMode: 'external', chfBrlRate: 10 } },
    cashFlow: { ...defaultCashFlow, referenceMonth: '2026-08', commitments: [], annualGoals: [], consortia: [], items }
  }
}

test('planned monthly surplus excludes actuals and does not deduct projection allocations again', () => {
  const state = fixture([income(5000), item('food', 1500), item('rent', 2000, { categoryId: 'housing' }), actual('paid', 9000), actual('received', 8000, { type: 'income', categoryId: 'salary' })])
  const before = structuredClone(state)
  const result = buildBudgetPlannedBalance(state)
  assert.equal(result.income, 5000)
  assert.equal(result.expenses, 3500)
  assert.equal(result.balance, 1500)
  assert.equal(result.status, 'surplus')
  assert.equal(result.complete, true)
  assert.equal(result.expenseRatio, 0.7)
  assert.equal(result.impact, 1500)
  assert.deepEqual(state, before)
})

test('deficit, balance and incomplete plans remain distinct', () => {
  const deficit = buildBudgetPlannedBalance(fixture([income(1000), item('food', 1200)]))
  assert.equal(deficit.balance, -200)
  assert.equal(deficit.status, 'deficit')
  assert.equal(deficit.complete, true)
  assert.equal(deficit.expenseRatio, 1.2)
  const balanced = buildBudgetPlannedBalance(fixture([income(1000), item('food', 1000)]))
  assert.equal(balanced.balance, 0)
  assert.equal(balanced.status, 'balanced')
  assert.equal(balanced.expenseRatio, 1)
  for (const entries of [[income(1000)], [item('food', 1000)], [income(0), item('food', 1000)]]) {
    const result = buildBudgetPlannedBalance(fixture(entries))
    assert.equal(result.status, 'incomplete')
    assert.equal(result.complete, false)
    assert.equal(result.expenseRatio, null)
  }
})

test('empty, zero-only and actual-only plans do not imply a balanced budget', () => {
  for (const entries of [[], [income(0), item('food', 0)], [actual('paid', 100)]]) {
    const result = buildBudgetPlannedBalance(fixture(entries))
    assert.equal(result.status, 'empty')
    assert.equal(result.complete, false)
    assert.equal(result.balance, 0)
    assert.equal(result.expenseRatio, null)
    assert.deepEqual(result.categories, [])
  }
})

test('category selection reports its contribution without redefining monthly surplus', () => {
  const state = fixture([income(5000), item('food', 1500), item('rent', 2000, { categoryId: 'housing' })])
  const housing = buildBudgetPlannedBalance(state, { categoryId: 'housing' })
  assert.equal(housing.balance, 1500)
  assert.equal(housing.income, 5000)
  assert.equal(housing.expenses, 3500)
  assert.equal(housing.impact, -2000)
  assert.equal(housing.selected.length, 1)
  assert.equal(housing.selected[0].categoryId, 'housing')
  assert.equal(housing.categories.length, 3)
  assert.equal(buildBudgetPlannedBalance(state, { categoryId: 'salary' }).impact, 5000)
  const missing = buildBudgetPlannedBalance(state, { categoryId: 'travel' })
  assert.deepEqual(missing.selected, [])
  assert.equal(missing.impact, 0)
  assert.equal(missing.balance, 1500)
})

test('custom categories aggregate multiple planned entries and retain source details', () => {
  const state = fixture([income(1000), item('first', 100, { categoryId: 'pets' }), item('second', 150, { categoryId: 'pets' })])
  state.customCategories = [{ id: 'pets', name: 'Animais', type: 'expense', budgetGroup: 'variable' }]
  const result = buildBudgetPlannedBalance(state, { categoryId: 'pets' })
  assert.equal(result.balance, 750)
  assert.equal(result.impact, -250)
  assert.equal(result.selected[0].category, 'Animais')
  assert.deepEqual(result.selected[0].entries.map(entry => entry.id), ['first', 'second'])
})

test('country scopes reconcile and explicit metadata takes priority over currency', () => {
  const state = fixture([
    income(5000), item('br-food', 2000),
    income(1000, { id: 'ch-salary', country: 'CH', currency: 'CHF' }), item('ch-food', 1200, { country: 'CH', currency: 'BRL' }),
    item('unknown', 300, { country: undefined })
  ])
  const all = buildBudgetPlannedBalance(state)
  const br = buildBudgetPlannedBalance({ ...state, budgetCountry: 'BR' })
  const ch = buildBudgetPlannedBalance({ ...state, budgetCountry: 'CH' })
  const unknown = buildBudgetPlannedBalance({ ...state, budgetCountry: 'unspecified' })
  assert.equal(br.balance, 3000)
  assert.equal(ch.income, 5000)
  assert.equal(ch.expenses, 1200)
  assert.equal(ch.balance, 3800)
  assert.equal(unknown.balance, -300)
  assert.equal(unknown.status, 'incomplete')
  assert.equal(all.balance, br.balance + ch.balance + unknown.balance)
  assert.equal(all.hasUnspecifiedCountry, true)
  assert.equal(ch.hasUnspecifiedCountry, false)
  assert.equal(unknown.hasUnspecifiedCountry, true)
})

test('operational exchange rates remain independent of the projection scenario', () => {
  const state = fixture([income(2000), item('foreign', 100, { currency: 'CHF' })])
  const result = buildBudgetPlannedBalance(state)
  assert.equal(result.expenses, 500)
  assert.equal(result.balance, 1500)
  assert.equal(result.categories.find(group => group.type === 'expense').entries[0].originalAmount, 100)
  assert.equal(result.categories.find(group => group.type === 'expense').entries[0].currency, 'CHF')
})

test('annual provisions and dated one-offs affect only the correct monthly plan', () => {
  const state = fixture([
    income(2000), item('annual', 1200, { frequency: 'annual' }),
    item('august', 300, { frequency: 'occasional', startDate: '2026-08-04' }),
    item('september', 700, { frequency: 'occasional', startDate: '2026-09-04' }),
    item('undated-plan', 500, { frequency: 'occasional' }),
    actual('undated-actual', 600, { startDate: '' })
  ])
  const august = buildBudgetPlannedBalance(state)
  assert.equal(august.expenses, 400)
  assert.equal(august.balance, 1600)
  assert.equal(august.annualCount, 1)
  assert.equal(august.undatedCount, 1)
  const september = buildBudgetPlannedBalance(state, { month: '2026-09' })
  assert.equal(september.expenses, 800)
  assert.equal(september.balance, 1200)
})

test('external pensions stay excluded and cash-funded pensions reduce the surplus', () => {
  const state = fixture([income(4500), item('food', 3000), item('pension', 500, { categoryId: 'private-pension' })])
  assert.equal(buildBudgetPlannedBalance(state).balance, 1500)
  state.plan.finappMethod.pensionMode = 'cash-funded'
  const result = buildBudgetPlannedBalance(state)
  assert.equal(result.balance, 1000)
  assert.equal(result.expenses, 3500)
  assert.equal(result.categories.find(group => group.categoryId === 'private-pension').impact, -500)
})

test('own transfer principal is excluded while identified fees remain planned expenses', () => {
  const state = fixture([
    income(2000), item('food', 500),
    item('own', 102, { transferDecision: 'own', transferMatch: { counterpart: 'incoming', fee: 2 } }),
    income(100, { id: 'incoming', categoryId: 'other-income', transferDecision: 'own', transferMatch: { counterpart: 'own', fee: 0 } }),
    item('investment', 200, { statementInternalTransfer: true })
  ])
  const result = buildBudgetPlannedBalance(state)
  assert.equal(result.income, 2000)
  assert.equal(result.expenses, 502)
  assert.equal(result.balance, 1498)
  assert.equal(result.categories.flatMap(group => group.entries).find(entry => entry.id === 'own').amount, 2)
})

test('generated annual goals, calendar commitments and consortium installments enter the same plan', () => {
  const state = fixture([income(5000)])
  state.cashFlow.annualGoals = [{ id: 'holiday', name: 'Férias', currency: 'BRL', amount: 1200, startYear: 2026, endYear: 2026, everyYears: 1, realGrowth: 0, categoryId: 'travel' }]
  state.cashFlow.commitments = [{ id: 'purchase', name: 'Compra', kind: 'goal', amount: 500, saved: 100, currency: 'BRL', date: '2026-08-05', categoryId: 'shopping' }]
  state.cashFlow.consortia = [{ id: 'house', name: 'Casa', currency: 'BRL', referenceMonth: '2026-08', stage: 'pending', useType: 'asset', credit: 120000, principal: 120000, months: 120, administration: 18000, reserve: 2400, insurance: 30, annualAdjustment: 0, ownBid: 0, embeddedBid: 0, purchaseValue: 0, assetReturn: 0, creditReturn: 0, awardMonth: null, earlyMonth: null, lateMonth: null, useMonth: null }]
  const result = buildBudgetPlannedBalance(state)
  assert.equal(result.expenses, 1700)
  assert.equal(result.balance, 3300)
  assert.equal(result.hasUnspecifiedCountry, true)
  assert.equal(result.categories.flatMap(group => group.entries).filter(entry => entry.annualGoalId || entry.commitmentId || entry.consortiumId).length, 3)
})

test('retirement boundaries and invalid month validation remain enforced', () => {
  const state = fixture([income(2000, { endMode: 'retirement' }), item('food', 500)])
  state.plan.retirementMonth = '2026-09'
  assert.equal(buildBudgetPlannedBalance(state).balance, 1500)
  const retired = buildBudgetPlannedBalance(state, { month: '2026-09' })
  assert.equal(retired.income, 0)
  assert.equal(retired.status, 'incomplete')
  assert.throws(() => buildBudgetPlannedBalance(state, { month: '2026-13' }), /Mês do orçamento inválido/)
})

test('display precision avoids floating-point deficit in an otherwise balanced plan', () => {
  const result = buildBudgetPlannedBalance(fixture([income(0.3), item('first', 0.1), item('second', 0.2)]))
  assert.equal(result.income, 0.3)
  assert.equal(result.expenses, 0.3)
  assert.equal(result.balance, 0)
  assert.equal(result.status, 'balanced')
})

test('a rounded expense category has an equal negative contribution at half a cent', () => {
  const result = buildBudgetPlannedBalance(fixture([income(1), item('tiny-annual', 0.06, { frequency: 'annual' })]), { categoryId: 'groceries' })
  assert.equal(result.selected[0].amount, 0.01)
  assert.equal(result.selected[0].impact, -0.01)
  assert.equal(result.impact, -0.01)
  assert.equal(result.balance, 0.99)
})

test('the total category impact reconciles with the monthly result after annual rounding', () => {
  const result = buildBudgetPlannedBalance(fixture([
    income(1), item('annual-food', 1, { frequency: 'annual' }),
    item('annual-home', 1, { frequency: 'annual', categoryId: 'housing' })
  ]))
  assert.equal(result.expenses, 0.17)
  assert.equal(result.balance, 0.83)
  assert.equal(result.impact, result.balance)
})

test('rounding reconciles both sides and remains stable when source entries change order', () => {
  const entries = [
    income(1, { frequency: 'annual' }),
    income(1, { id: 'business-income', categoryId: 'business', frequency: 'annual' }),
    item('annual-food', 1, { frequency: 'annual' }),
    item('annual-home', 1, { frequency: 'annual', categoryId: 'housing' })
  ]
  const result = buildBudgetPlannedBalance(fixture(entries))
  assert.equal(result.income, 0.17)
  assert.equal(result.expenses, 0.17)
  assert.equal(result.balance, 0)
  assert.equal(result.impact, 0)
  const amounts = Object.fromEntries(result.categories.map(group => [group.categoryId, group.amount]))
  assert.deepEqual(amounts, { groceries: 0.09, housing: 0.08, salary: 0.08, business: 0.09 })
  const reordered = buildBudgetPlannedBalance(fixture([...entries].reverse()))
  assert.deepEqual(reordered.categories.map(group => [group.categoryId, group.amount, group.impact]), result.categories.map(group => [group.categoryId, group.amount, group.impact]))
})

test('subcent category allocation never represents a zero expense as negative zero', () => {
  const result = buildBudgetPlannedBalance(fixture([
    income(1), item('annual-food', 0.06, { frequency: 'annual' }),
    item('annual-home', 0.06, { frequency: 'annual', categoryId: 'housing' })
  ]), { categoryId: 'housing' })
  assert.equal(result.expenses, 0.01)
  assert.equal(result.balance, 0.99)
  assert.equal(result.selected[0].amount, 0)
  assert.equal(result.selected[0].impact, 0)
  assert.equal(result.impact, 0)
  assert.equal(Object.is(result.impact, -0), false)
})

test('displayed entry amounts reconcile with their category without changing raw monthly values', () => {
  for (const [annualAmount, categoryAmount, firstDisplay, secondDisplay] of [[100, 16.67, 8.34, 8.33], [0.06, 0.01, 0.01, 0]]) {
    const entries = [income(1000), item('annual-food-a', annualAmount, { frequency: 'annual' }), item('annual-food-b', annualAmount, { frequency: 'annual' })]
    const state = fixture(entries)
    const before = structuredClone(state)
    const result = buildBudgetPlannedBalance(state, { categoryId: 'groceries' })
    const group = result.selected[0]
    assert.equal(group.amount, categoryAmount)
    assert.deepEqual(Object.fromEntries(group.entries.map(entry => [entry.id, entry.displayAmount])), { 'annual-food-a': firstDisplay, 'annual-food-b': secondDisplay })
    assert.equal(group.entries.reduce((total, entry) => total + Math.round(entry.displayAmount * 100), 0), Math.round(group.amount * 100))
    assert.ok(group.entries.every(entry => entry.amount === annualAmount / 12 && entry.originalAmount === annualAmount))
    assert.deepEqual(state, before)
    const reversed = buildBudgetPlannedBalance(fixture([...entries].reverse()), { categoryId: 'groceries' })
    assert.deepEqual(Object.fromEntries(reversed.selected[0].entries.map(entry => [entry.id, entry.displayAmount])), { 'annual-food-a': firstDisplay, 'annual-food-b': secondDisplay })
  }
})
