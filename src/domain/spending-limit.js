// Limite de despesas: 65% da renda (docs/product/limite-despesas.md).
// Função pura. Usa a mesma base da taxa de poupança (flowBasis), então
// uso + poupança = 100%. O limite vale para o total: nenhuma categoria tem um
// limite próprio, e o excesso se explica em três partes que fecham em centavos.
import { budgetExpenseCategories } from './budget-overview.js'
import { buildBudgetMonths } from './monthly-budget.js'
import { flowBasis, groupOf } from './spending-flow.js'

export const spendingLimitSettings = Object.freeze({ limit: 0.65, near: 0.6 })

const cents = value => Math.round((Number(value) || 0) * 100)
// Zero is never -0.
const amount = value => value / 100 || 0
const largestCount = 5

function limitStatus(income, consumption, limit) {
  if (income <= 0) return 'unavailable'
  if (consumption > income) return 'over-income'
  if (consumption > limit) return 'above'
  return consumption >= Math.round(income * spendingLimitSettings.near) ? 'near' : 'within'
}

export function analyzeSpendingLimit(months, { customCategories = [], today = new Date() } = {}) {
  const flow = flowBasis(months, customCategories)
  const used = months.filter(month => flow.months.includes(month.key))
  const income = cents(flow.income), consumption = cents(flow.consumption)
  const limit = Math.round(income * spendingLimitSettings.limit)
  const excess = consumption - limit
  const status = limitStatus(income, consumption, limit)
  const entries = Object.fromEntries(['planned', 'actual'].map(kind => [kind, used.flatMap(month => month.entries[kind])]))
  const categories = budgetExpenseCategories({ entries }).categories.filter(row => groupOf(row.categoryId, customCategories) !== 'pension')
  const largest = categories.map(row => ({ categoryId: row.categoryId, category: row.category, amount: cents(row[flow.basis]) }))
    .filter(row => row.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category, 'pt-BR'))
    .slice(0, largestCount)
    .map(row => ({ ...row, amount: amount(row.amount), share: income > 0 ? row.amount / income : null }))

  // The split needs a plan on both sides of the same months.
  const planned = flowTotals(entries.planned, customCategories)
  const comparable = status !== 'unavailable' && flow.basis === 'actual' && planned.income > 0 && planned.consumption > 0
  let parts = null, over = [], below = { count: 0, amount: 0 }, usageIfOverReturned = null
  if (comparable) {
    const plan = planned.consumption - Math.round(planned.income * spendingLimitSettings.limit)
    const spending = consumption - planned.consumption
    parts = { plan: amount(plan), spending: amount(spending), income: amount(excess - plan - spending) }
    const rows = categories.map(row => ({ row, delta: cents(row.actual) - cents(row.planned) }))
    const above = rows.filter(item => item.delta > 0).sort((a, b) => b.delta - a.delta || a.row.category.localeCompare(b.row.category, 'pt-BR'))
    const overTotal = above.reduce((total, item) => total + item.delta, 0)
    over = above.map(({ row, delta }) => ({ categoryId: row.categoryId, category: row.category, planned: amount(cents(row.planned)), actual: amount(cents(row.actual)), excess: amount(delta), unplanned: cents(row.planned) <= 0, enough: excess > 0 && delta >= excess }))
    below = { count: rows.filter(item => item.delta < 0).length, amount: amount(spending - overTotal) }
    usageIfOverReturned = (consumption - overTotal) / income
  }
  const todayMonth = today.toISOString().slice(0, 7)
  return {
    status, basis: flow.basis, months: flow.months,
    currentMonth: flow.basis === 'actual' && flow.months.includes(todayMonth) ? todayMonth : null,
    income: amount(income), consumption: amount(consumption), debt: amount(cents(flow.groups.debt)),
    limitAmount: amount(limit), excess: amount(excess), usage: income > 0 ? flow.consumption / flow.income : null,
    parts, over, below, usageIfOverReturned, largest
  }
}

function flowTotals(entries, customCategories) {
  let income = 0, consumption = 0
  for (const entry of entries) {
    if (entry.type === 'income') income += entry.amount
    else if (groupOf(entry.categoryId, customCategories) !== 'pension') consumption += entry.amount
  }
  return { income: cents(income), consumption: cents(consumption) }
}

// Same months as the report, without building the whole report.
export function spendingLimitForState(state, { today = new Date() } = {}) {
  const reference = /^\d{4}-(0[1-9]|1[0-2])$/.test(state.cashFlow?.referenceMonth || '') ? state.cashFlow.referenceMonth : today.toISOString().slice(0, 7)
  const keys = Array.from({ length: Number(reference.slice(5)) }, (_, index) => `${reference.slice(0, 4)}-${String(index + 1).padStart(2, '0')}`)
  return analyzeSpendingLimit(buildBudgetMonths(state, keys), { customCategories: state.customCategories || [], today })
}
