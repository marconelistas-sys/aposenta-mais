import { categoryById } from '../data/cash-flow-categories.js'

export function groupOf(categoryId, customCategories) {
  const group = categoryById(categoryId, customCategories)?.budgetGroup
  return ['essential', 'variable', 'debt', 'pension'].includes(group) ? group : 'other'
}

// Income and consumption on the basis that has data: realized months with both
// income and expense records, or the plan when nothing was realized yet.
export function flowBasis(months, customCategories) {
  const realized = months.filter(month => month.entries.actual.some(entry => entry.type === 'income') && month.entries.actual.some(entry => entry.type === 'expense'))
  const basis = realized.length ? 'actual' : 'planned'
  const used = basis === 'actual' ? realized : months
  const groups = { essential: 0, variable: 0, debt: 0, pension: 0, other: 0 }
  let income = 0
  for (const month of used) {
    for (const entry of month.entries[basis]) {
      if (entry.type === 'income') income += entry.amount
      else groups[groupOf(entry.categoryId, customCategories)] += entry.amount
    }
  }
  const consumption = groups.essential + groups.variable + groups.debt + groups.other
  return { basis, months: used.map(month => month.key), monthCount: used.length, income, groups, consumption, savings: income - consumption, monthlyIncome: used.length ? income / used.length : 0 }
}
