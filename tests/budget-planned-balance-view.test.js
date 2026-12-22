import test from 'node:test'
import assert from 'node:assert/strict'
import { renderBudgetPlannedBalance, budgetPlannedBalanceView, resetBudgetPlannedBalance } from '../src/features/cash-flow/budget-planned-balance.js'
import { resetBudgetEntriesView } from '../src/features/cash-flow/budget-entries-view.js'
import { defaultCashFlow } from '../src/data/mock-cash-flow.js'

const item = (id, type, categoryId, amount, patch = {}) => ({ id, description: id, type, categoryId, amount, currency: 'BRL', country: 'BR', frequency: 'monthly', recordKind: 'planned', ...patch })
const fixture = () => ({
  currency: 'BRL', valuesHidden: false, budgetCountry: 'BR', customCategories: [],
  exchangeRates: { date: '2026-08-01', rates: { EUR: 1, BRL: 5, CHF: 1, USD: 1 } },
  plan: { finappMethod: { pensionMode: 'external' } },
  cashFlow: { ...defaultCashFlow, referenceMonth: '2026-08', annualGoals: [], commitments: [], consortia: [], items: [
    item('Salário', 'income', 'salary', 5000), item('Aluguel', 'expense', 'housing', 2000), item('Mercado', 'expense', 'groceries', 1500)
  ] }
})
test.beforeEach(resetBudgetPlannedBalance)

test('planned view explains the monthly scope and preserves the total when filtering a category', () => {
  budgetPlannedBalanceView.categoryId = 'housing'
  const html = renderBudgetPlannedBalance(fixture())
  assert.match(html, /agosto de 2026 · Brasil · BRL/)
  assert.match(html, /data-planned-balance-total>R\$\s?1\.500,00/)
  assert.match(html, /Impacto da categoria no saldo: <strong>−R\$\s?2\.000,00/)
  assert.match(html, /data-planned-balance-category="housing"/)
  assert.doesNotMatch(html, /data-planned-balance-category="groceries"/)
  assert.match(html, /data-edit-budget-category="item"/)
  assert.match(html, /sem saldo bancário inicial/)
  assert.match(html, /divididos por 12/)
  assert.match(html, /data-review-month-records="planned" data-keep-budget-country/)
})

test('deficit keeps the arithmetic sign and describes the shortfall in words', () => {
  const state = fixture()
  state.cashFlow.items[0].amount = 1000
  const html = renderBudgetPlannedBalance(state)
  assert.match(html, /Falta prevista no fim do mês/)
  assert.match(html, /Resultado planejado<\/dt><dd>−R\$\s?2\.500,00/)
  assert.match(html, /350%/)
  assert.doesNotMatch(html, /Esta é a margem para gastos adicionais/)
})

test('balanced and incomplete plans do not claim there is money left to spend', () => {
  const state = fixture()
  state.cashFlow.items[0].amount = 3500
  assert.match(renderBudgetPlannedBalance(state), /Orçamento equilibrado/)
  state.cashFlow.items = state.cashFlow.items.filter(row => row.type === 'income')
  const html = renderBudgetPlannedBalance(state)
  assert.match(html, /Planejamento incompleto/)
  assert.match(html, /Complete o planejamento/)
  assert.doesNotMatch(html, /Esta é a margem|class="planned-balance-track"/)
})

test('empty view offers a planned entry and actual-only records do not become a forecast', () => {
  const state = fixture()
  state.cashFlow.items = [item('Pago', 'expense', 'housing', 999999, { recordKind: 'actual', frequency: 'occasional', startDate: '2026-08-01' })]
  const html = renderBudgetPlannedBalance(state)
  assert.match(html, /Nenhum lançamento planejado/)
  assert.match(html, /data-new-cash-item data-new-cash-item-kind="planned"/)
  assert.doesNotMatch(html, /999|data-planned-balance-status|equilibrado/)
})

test('privacy removes numbers, category names, signs, details, allocation and financial status', () => {
  const state = fixture()
  state.valuesHidden = true
  const html = renderBudgetPlannedBalance(state)
  assert.match(html, /Valores ocultos/)
  assert.doesNotMatch(html, /1\.500|5\.000|%|−|Aluguel|Mercado|data-planned-balance-status|data-planned-balance-total|<select|<details/)
})

test('empty forecast identifies undated plans that need a month before they can enter the result', () => {
  const state = fixture()
  state.cashFlow.items = [item('Compra sem data', 'expense', 'shopping', 100, { frequency: 'occasional' })]
  const html = renderBudgetPlannedBalance(state)
  assert.match(html, /Há planejados eventuais sem data/)
  assert.match(html, /Planejar o mês/)
  assert.doesNotMatch(html, /data-planned-balance-total/)
})

test('annual detail displays the cents allocated to the category while preserving the monthly basis', () => {
  const state = fixture()
  state.cashFlow.items = [item('Renda', 'income', 'salary', 1000), item('Seguro A', 'expense', 'insurance', 100, { frequency: 'annual' }), item('Seguro B', 'expense', 'insurance', 100, { frequency: 'annual' })]
  const html = renderBudgetPlannedBalance(state)
  assert.match(html, /−R\$\s?16,67/)
  assert.match(html, /R\$\s?8,34/)
  assert.match(html, /R\$\s?8,33/)
  assert.match(html, /Provisão mensal: valor anual dividido por 12/)
})

test('empty category remains recoverable after changing country and unsafe content is escaped', () => {
  const state = fixture()
  budgetPlannedBalanceView.categoryId = 'travel'
  assert.match(renderBudgetPlannedBalance(state), /Nenhum planejado nesta categoria/)
  assert.match(renderBudgetPlannedBalance(state), /data-planned-balance-clear/)
  state.customCategories = [{ id: 'pets', name: '<img src=x>', type: 'expense' }]
  state.cashFlow.items.push(item('<script>bad</script>', 'expense', 'pets', 100))
  budgetPlannedBalanceView.categoryId = 'pets'
  const html = renderBudgetPlannedBalance(state)
  assert.match(html, /&lt;img src=x&gt;/)
  assert.match(html, /&lt;script&gt;bad&lt;\/script&gt;/)
  assert.doesNotMatch(html, /<img|<script/)
  resetBudgetEntriesView()
  assert.equal(budgetPlannedBalanceView.categoryId, 'all')
})
