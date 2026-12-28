import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMonthlyBudget, totalBudgetEntries } from '../src/domain/monthly-budget.js'
import { state, resetState } from '../src/app/state.js'
import { filterBudgetEntries, resetBudgetEntriesView } from '../src/features/cash-flow/budget-entries-view.js'

const entry = (patch = {}) => ({ type: 'expense', recordKind: 'planned', frequency: 'monthly', convertedAmount: 100, isActive: true, isIncluded: true, ...patch })

test.beforeEach(() => { resetState(); resetBudgetEntriesView() })

test('without filters the list totals match the monthly budget', () => {
  const budget = buildMonthlyBudget(state)
  const totals = totalBudgetEntries(budget.convertedItems)
  assert.ok(budget.planned.count > 0)
  assert.deepEqual(totals.planned, budget.planned)
  assert.deepEqual(totals.actual, budget.actual)
})

test('planned and actual stay apart and annual entries count one twelfth', () => {
  const totals = totalBudgetEntries([
    entry({ type: 'income', convertedAmount: 1000 }),
    entry({ frequency: 'annual', convertedAmount: 1200 }),
    entry({ recordKind: 'actual', convertedAmount: 80 })
  ])
  assert.deepEqual(totals.planned, { income: 1000, expenses: 100, balance: 900, count: 2 })
  assert.deepEqual(totals.actual, { income: 0, expenses: 80, balance: -80, count: 1 })
})

test('listed entries outside the month budget are not added and are counted by reason', () => {
  const totals = totalBudgetEntries([
    entry(),
    entry({ isIncluded: false, isActive: false }),
    entry({ isIncluded: false, frequency: 'occasional', startDate: '' }),
    entry({ isIncluded: false })
  ])
  assert.equal(totals.planned.expenses, 100)
  assert.deepEqual(totals.excluded, { count: 3, outsideMonth: 1, undated: 1, outsideBudget: 1 })
})

test('a type filter changes only the total of what is listed', () => {
  const budget = buildMonthlyBudget(state)
  const items = filterBudgetEntries(budget.convertedItems, { search: '', period: 'active', type: 'expense', recordKind: 'planned' }, 'all')
  const totals = totalBudgetEntries(items)
  assert.equal(totals.planned.income, 0)
  assert.equal(totals.planned.expenses, budget.planned.expenses)
  assert.equal(totals.actual.count, 0)
})
