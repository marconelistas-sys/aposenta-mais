import test from 'node:test'
import assert from 'node:assert/strict'
import { budgetEntriesView, readBudgetFilters, resetBudgetEntriesView, sortBudgetEntries } from '../src/features/cash-flow/budget-entries-view.js'
import { renderBudgetEntries, renderBudgetEntryResults } from '../src/features/cash-flow/cash-flow.js'
import { resetState, state } from '../src/app/state.js'

const item = (id, description, amount, patch = {}) => ({ id, description, amount, convertedAmount: amount, currency: 'BRL', category: { name: 'Mercado' }, type: 'expense', recordKind: 'planned', frequency: 'monthly', isActive: true, isIncluded: true, ...patch })
const items = [
  item('b', 'padaria', 200), item('a', 'Água', 100, { currency: 'CHF' }), item('d', '', 50),
  item('c', 'Viagem', 1200, { frequency: 'annual' }), item('e', 'Aluguel', 200), item('t', 'Transferência', 900, { convertedAmount: 0, isIncluded: false })
]
const context = { currency: 'BRL', exchangeRates: { rates: { EUR: 1, BRL: 6, CHF: 1, USD: 1 } } }
const order = sort => sortBudgetEntries(items, sort, context).map(row => row.id).join('')

test.beforeEach(() => { resetState(); resetBudgetEntriesView() })

test('orders by name without accents or case, using the category when there is no description', () => {
  assert.equal(order('name'), 'aedbtc')
  assert.equal(order('registered'), items.map(row => row.id).join(''))
})

test('orders by monthly amount in the overview currency, with ties by name, without mutating the list', () => {
  const before = structuredClone(items)
  assert.equal(order('highest'), 'taebcd')
  assert.equal(order('lowest'), 'dcebat')
  assert.deepEqual(items, before)
})

test('orders by date and time, with undated entries last in both directions and ties by name', () => {
  const dated = [
    item('n', 'Sem data', 1), item('o', 'Antigo', 1, { startDate: '2025-12-31' }), item('z', 'Zebra', 1, { startDate: '2026-12-02' }),
    item('m', 'Manhã', 1, { startDate: '2026-12-05', transactionTime: '08:10' }), item('t', 'Tarde', 1, { startDate: '2026-12-05', transactionTime: '18:03' }), item('a', 'Água', 1, { startDate: '2026-12-02' })
  ]
  const by = sort => sortBudgetEntries(dated, sort, context).map(row => row.id).join('')
  assert.equal(by('newest'), 'tmazon')
  assert.equal(by('oldest'), 'oazmtn')
})

test('the list follows the chosen order and an unknown order is ignored', () => {
  const read = sort => readBudgetFilters({ elements: { namedItem: name => name === 'sort' ? { value: sort } : null } })
  read('name')
  const html = renderBudgetEntryResults({ convertedItems: items })
  assert.ok(html.indexOf('>Aluguel<') < html.indexOf('>padaria<') && html.indexOf('>padaria<') < html.indexOf('>Viagem<'))
  assert.match(renderBudgetEntries(), /<option value="name" selected/)
  read('invalid')
  assert.equal(budgetEntriesView.sort, 'name')
})

test('hidden values never reveal the order by amount', () => {
  budgetEntriesView.sort = 'highest'
  state.valuesHidden = true
  const html = renderBudgetEntryResults({ convertedItems: items })
  assert.ok(html.indexOf('>Aluguel<') < html.indexOf('>Transferência<'))
  assert.match(renderBudgetEntries(), /<option value="name" selected[\s\S]*<option value="highest"\s+disabled/)
})
