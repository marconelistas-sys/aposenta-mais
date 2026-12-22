import { buildMonthlyBudget } from './monthly-budget.js'

const cents = value => Math.round((value + Number.EPSILON) * 100) / 100

// Allocate rounding cents within each side so categories reconcile with the
// displayed equation, including annual provisions with fractions of a cent.
function distributeCents(rows, total, key, field = 'amount') {
  const side = rows.map(item => ({ item, raw: item.amount * 100 }))
  for (const row of side) row.units = Math.floor(row.raw)
  const remaining = Math.round(total * 100) - side.reduce((sum, row) => sum + row.units, 0)
  side.sort((a, b) => (b.raw - b.units) - (a.raw - a.units) || a.item[key].localeCompare(b.item[key]))
  side.forEach((row, index) => { row.item[field] = (row.units + (index < remaining ? 1 : 0)) / 100 })
}

// A category selects the composition, never the month's overall result.
// This is an operational budget with monthly provisions, not a bank balance.
export function buildBudgetPlannedBalance(state, { month = state.cashFlow.referenceMonth, categoryId = 'all' } = {}) {
  const period = buildMonthlyBudget(state, month)
  const income = cents(period.planned.income)
  const expenses = cents(period.planned.expenses)
  const balance = cents(income - expenses)
  const complete = period.records.planned.income > 0 && period.records.planned.expenses > 0
  const status = !period.planned.count ? 'empty' : !complete ? 'incomplete' : balance < 0 ? 'deficit' : balance > 0 ? 'surplus' : 'balanced'
  const groups = new Map()
  for (const entry of period.entries.planned) {
    const key = `${entry.type}:${entry.categoryId}`
    if (!groups.has(key)) groups.set(key, { categoryId: entry.categoryId, category: entry.category, type: entry.type, amount: 0, entries: [] })
    const group = groups.get(key)
    group.amount += entry.amount
    group.entries.push(entry)
  }
  const grouped = [...groups.values()]
  distributeCents(grouped.filter(group => group.type === 'income'), income, 'categoryId')
  distributeCents(grouped.filter(group => group.type === 'expense'), expenses, 'categoryId')
  for (const group of grouped) distributeCents(group.entries, group.amount, 'id', 'displayAmount')
  const categories = [...groups.values()].map(group => ({
    ...group, impact: group.amount === 0 ? 0 : group.amount * (group.type === 'income' ? 1 : -1)
  })).sort((a, b) => a.type.localeCompare(b.type) || a.category.localeCompare(b.category, 'pt-BR'))
  const selected = categoryId === 'all' ? categories : categories.filter(group => group.categoryId === categoryId)
  const impact = cents(selected.reduce((sum, group) => sum + group.impact, 0))
  return {
    month, income, expenses, balance, complete, status, categories, selected, impact,
    expenseRatio: complete && income > 0 ? expenses / income : null,
    annualCount: period.records.planned.annual,
    undatedCount: period.excluded.undated.filter(item => item.recordKind === 'planned').length,
    hasUnspecifiedCountry: period.entries.planned.some(entry => entry.country === 'unspecified')
  }
}
