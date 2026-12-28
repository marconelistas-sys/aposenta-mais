import test from 'node:test'
import assert from 'node:assert/strict'
import { state, resetState } from '../src/app/state.js'
import { budgetEntriesView, resetBudgetEntriesView } from '../src/features/cash-flow/budget-entries-view.js'
import { budgetOwnerView } from '../src/shared/household-owner.js'
import { renderBudgetEntries, renderBudgetEntryResults, updateBudgetEntryResults } from '../src/features/cash-flow/cash-flow.js'
import { actualItem, budgetCategoriesState, plannedItem } from './fixtures/budget-categories-state.js'

// October 2026 in CHF. Planned: 6000 in, 450 + 1200/12 out. Actual: 820 out.
const items = () => [
  plannedItem('p-salario', 'salary', 6000, 'Salário', { householdOwner: 'primary' }),
  plannedItem('p-restaurantes', 'dining', 450, 'Restaurantes', { householdOwner: 'spouse' }),
  plannedItem('p-viagem', 'travel', 1200, 'Viagem anual', { frequency: 'annual' }),
  actualItem('a-restaurantes', 'dining', 820, '2026-10-15', 'Restaurantes outubro'),
  actualItem('a-setembro', 'dining', 77, '2026-09-15', 'Jantar de setembro')
]
function load(list = items()) {
  resetState()
  resetBudgetEntriesView()
  const plan = budgetCategoriesState({ items: list })
  Object.assign(state, { currency: plan.currency, valuesHidden: false, cashFlow: { ...state.cashFlow, ...plan.cashFlow }, plan: { ...state.plan, ...plan.plan } })
}
const total = () => {
  const html = renderBudgetEntryResults()
  const start = html.indexOf('<div class="budget-list-total"')
  return start < 0 ? '' : html.slice(start, html.indexOf('<div class="cash-item-list"')).replace(/\u00a0/g, ' ')
}
const cell = (html, row, kind) => html.match(new RegExp(`data-budget-total-row="${row}"[\\s\\S]*?<td[^>]*data-kind="${kind}"[^>]*>([\\s\\S]*?)</td>`))?.[1].replace(/<[^>]+>/g, '')

test.beforeEach(() => load())

test('without filters the total shows planned and actual apart, for the month and in the overview currency', () => {
  const html = total()
  assert.match(html, /<caption>Total da lista em outubro de 2026<\/caption>/)
  assert.equal(cell(html, 'income', 'planned'), 'CHF 6.000,00')
  assert.equal(cell(html, 'expenses', 'planned'), 'CHF 550,00', 'anual entra com 1/12')
  assert.equal(cell(html, 'balance', 'planned'), 'CHF 5.450,00')
  assert.equal(cell(html, 'income', 'actual'), 'Nada lançado')
  assert.equal(cell(html, 'expenses', 'actual'), 'CHF 820,00')
  assert.equal(cell(html, 'balance', 'actual'), '−CHF 820,00')
  assert.match(html, /em CHF, a moeda da visão geral\. Registros anuais entram com 1\/12/)
  assert.doesNotMatch(html, /data-budget-total-excluded/)
})

test('the total comes after the count and before the list, outside the live region', () => {
  const html = renderBudgetEntryResults()
  assert.ok(html.indexOf('role="status"') < html.indexOf('data-budget-list-total'))
  assert.ok(html.indexOf('data-budget-list-total') < html.indexOf('cash-item-list'))
  assert.equal((html.match(/role="status"|aria-live/g) || []).length, 1)
  assert.match(html, /<p role="status">4 de 5 lançamentos exibidos<\/p>/)
  assert.match(renderBudgetEntries(), /Os filtros mudam apenas a lista e o total dela\. Na lista, os valores são por ocorrência, na moeda original\./)
})

test('type and record filters hide the metrics and the kind that do not apply', () => {
  budgetEntriesView.type = 'expense'
  let html = total()
  assert.equal(cell(html, 'expenses', 'planned'), 'CHF 550,00')
  assert.doesNotMatch(html, /Receitas|Saldo/)
  budgetEntriesView.recordKind = 'planned'
  html = total()
  assert.doesNotMatch(html, /Realizado|data-kind="actual"/)
  Object.assign(budgetEntriesView, { type: 'income', recordKind: 'all' })
  html = total()
  assert.equal(cell(html, 'income', 'planned'), 'CHF 6.000,00')
  assert.doesNotMatch(html, /Despesas|Saldo/)
  Object.assign(budgetEntriesView, { type: 'all', recordKind: 'actual' })
  html = total()
  assert.equal(cell(html, 'expenses', 'actual'), 'CHF 820,00')
  assert.doesNotMatch(html, /Planejado|data-kind="planned"/)
})

test('search and ownership change the total together with the list', () => {
  budgetEntriesView.search = 'restaurantes'
  const target = { innerHTML: '' }
  updateBudgetEntryResults({ querySelector: () => target })
  const html = target.innerHTML.replace(/\u00a0/g, ' ')
  assert.equal(cell(html, 'expenses', 'planned'), 'CHF 450,00')
  assert.equal(cell(html, 'expenses', 'actual'), 'CHF 820,00')
  assert.doesNotMatch(html, /data-budget-total-row="(income|balance)"/)
  budgetEntriesView.search = ''
  budgetOwnerView.selected = 'primary'
  assert.equal(cell(total(), 'income', 'planned'), 'CHF 6.000,00')
  assert.equal(cell(total(), 'income', 'actual'), 'Nada lançado')
  assert.doesNotMatch(total(), /Despesas/)
})

test('listed entries left out of the sum are counted by reason', () => {
  budgetEntriesView.period = 'all'
  assert.match(total(), /1 lançamento da lista não entra na soma: fora do mês\./)
  load([...items(),
    plannedItem('p-sem-data', 'dining', 33, 'Sem data', { frequency: 'occasional', startDate: '' }),
    plannedItem('p-previdencia', 'private-pension', 200, 'Previdência em folha')])
  budgetEntriesView.period = 'all'
  const html = total()
  assert.match(html, /3 lançamentos da lista não entram na soma: 1 fora do mês, 1 sem data, 1 fora do orçamento\./)
  assert.equal(cell(html, 'expenses', 'planned'), 'CHF 550,00')
})

test('no results show no total, and results outside the month explain why there is nothing to add', () => {
  budgetEntriesView.search = 'inexistente'
  assert.equal(total(), '')
  Object.assign(budgetEntriesView, { search: 'setembro', period: 'all' })
  const html = total()
  assert.match(html, /Nada a somar em outubro de 2026\./)
  assert.match(html, /1 lançamento da lista não entra na soma: fora do mês\./)
  assert.doesNotMatch(html, /<table|CHF/)
})

test('hidden values leak neither the amount nor the sign', () => {
  state.valuesHidden = true
  const html = total()
  assert.equal(cell(html, 'balance', 'actual'), 'CHF •••••')
  assert.equal(cell(html, 'balance', 'planned'), 'CHF •••••')
  assert.doesNotMatch(html, /unfavorable|−|\d,\d{2}|820|550/)
})

test('a zero balance is neutral, even with a rounding leftover, and a negative one is not', () => {
  load([plannedItem('in', 'salary', 0.3, 'Entrada'), plannedItem('a', 'dining', 0.1, 'A'), plannedItem('b', 'dining', 0.2, 'B')])
  assert.equal(cell(total(), 'balance', 'planned'), 'CHF 0,00')
  assert.doesNotMatch(total(), /unfavorable/)
  load([plannedItem('in', 'salary', 100, 'Entrada'), plannedItem('a', 'dining', 150, 'A')])
  assert.match(total(), /data-tone="unfavorable">−CHF 50,00/)
})
