import { budgetCountryView } from '../../shared/budget-country.js'
import { resetBudgetOverview } from './budget-overview.js'
import { resetBudgetCategories } from './budget-categories.js'
import { resetBudgetYearToDate } from './budget-year-to-date.js'
import { resetBudgetPlannedBalance } from './budget-planned-balance.js'
import { convertCurrency } from '../../shared/exchange-rates.js'
import { budgetOwnerView, filterByHouseholdOwner } from '../../shared/household-owner.js'

export const budgetEntriesView = { search: '', period: 'active', type: 'all', recordKind: 'all', sort: 'registered' }
export function resetBudgetEntriesView() {
  resetBudgetOverview()
  resetBudgetCategories()
  resetBudgetYearToDate()
  resetBudgetPlannedBalance()
  Object.assign(budgetEntriesView, { search: '', period: 'active', type: 'all', recordKind: 'all', sort: 'registered' })
  budgetOwnerView.selected = 'all'
  budgetCountryView.selected = 'all'
}
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
export function filterBudgetEntries(items, filters = budgetEntriesView, owner = budgetOwnerView.selected) {
  const query = normalize(filters.search).trim()
  return filterByHouseholdOwner(items, owner).filter(item => {
    const active = item.isActive && !(item.frequency === 'occasional' && !item.startDate)
    return (filters.period === 'all' || active)
      && (filters.type === 'all' || item.type === filters.type)
      && (filters.recordKind === 'all' || item.recordKind === filters.recordKind)
      && (!query || normalize(`${item.description || ''} ${item.category?.name || ''}`).includes(query))
  })
}

export const budgetSortLabels = { registered: 'Ordem de cadastro', newest: 'Data (mais recente)', oldest: 'Data (mais antiga)', name: 'Nome (A a Z)', highest: 'Maior valor', lowest: 'Menor valor' }
// With hidden values, an order by amount would reveal which entries are larger.
export const visibleBudgetSort = valuesHidden => valuesHidden && ['highest', 'lowest'].includes(budgetEntriesView.sort) ? 'name' : budgetEntriesView.sort

// Orders by the amount shown in the list, also for entries outside the budget.
// Annual entries count per month, in the overview currency, as in the list total.
export function sortBudgetEntries(items, sort, { currency, exchangeRates }) {
  const compareNames = (a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true })
  if (['newest', 'oldest'].includes(sort)) {
    // The date shown in the list, then the time when the statement has it.
    // Entries without a date always come last.
    const rows = items.map(item => ({ item, name: item.description || item.category?.name || '', date: item.startDate || '', moment: `${item.startDate || ''} ${item.transactionTime || ''}` }))
    const direction = sort === 'newest' ? -1 : 1
    return rows.sort((a, b) => !a.date - !b.date || direction * ((a.moment > b.moment) - (a.moment < b.moment)) || compareNames(a.name, b.name)).map(row => row.item)
  }
  if (!['name', 'highest', 'lowest'].includes(sort)) return items
  const rows = items.map(item => ({
    item,
    name: item.description || item.category?.name || '',
    value: sort === 'name' ? 0 : convertCurrency(item.amount, item.currency, currency, exchangeRates) / (item.frequency === 'annual' ? 12 : 1)
  }))
  const direction = sort === 'lowest' ? 1 : -1
  return rows.sort((a, b) => direction * (a.value - b.value) || compareNames(a.name, b.name)).map(row => row.item)
}

export function readBudgetFilters(form) {
  const field = name => form.elements.namedItem(name)?.value || ''
  budgetEntriesView.search = field('search').slice(0, 100)
  for (const [key, allowed] of Object.entries({ period: ['active', 'all'], type: ['all', 'income', 'expense'], recordKind: ['all', 'planned', 'actual'], sort: Object.keys(budgetSortLabels) })) {
    if (allowed.includes(field(key))) budgetEntriesView[key] = field(key)
  }
  budgetOwnerView.selected = field('owner') || 'all'
}
