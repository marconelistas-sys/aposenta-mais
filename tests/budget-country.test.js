import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMonthlyBudget } from '../src/domain/monthly-budget.js'
import { buildBudgetYear } from '../src/domain/budget-overview.js'
import { sanitizeCashFlow, sanitizeCashFlowItem } from '../src/app/state-storage.js'
import { sanitizeLedger } from '../src/domain/accounts.js'
import { budgetItemCountry } from '../src/domain/budget-country.js'
import { mergeStatementItem } from '../src/domain/statement-batch.js'
import { renderBudgetCountry, renderBudgetCountrySettings } from '../src/features/cash-flow/budget-country.js'
import { renderBudgetPlannedBalance } from '../src/features/cash-flow/budget-planned-balance.js'
import { budgetCountryView, budgetCountryState } from '../src/shared/budget-country.js'
import { defaultCashFlow } from '../src/data/mock-cash-flow.js'
const item = (id, amount, country, patch = {}) => ({ id, amount, country, description: id, type: 'expense', categoryId: 'groceries', currency: 'BRL', frequency: 'monthly', recordKind: 'planned', ...patch })
const fixture = () => ({ currency: 'BRL', valuesHidden: false, customCategories: [], exchangeRates: { rates: { EUR: 1, BRL: 5, CHF: 1, USD: 1 } }, plan: { finappMethod: { pensionMode: 'external' } }, cashFlow: { ...defaultCashFlow, referenceMonth: '2026-08', annualGoals: [], commitments: [], consortia: [], ledger: { accounts: [{ id: 'ch', country: 'CH', name: 'Conta suíça em reais', currency: 'BRL', openingDate: '2026-01-01', openingBalance: 0 }], movements: [{ id: 'purchase', budgetCategoryId: 'groceries', accountId: 'ch', type: 'expense', amount: 200, date: '2026-08-02' }] }, items: [item('br-income', 5000, 'BR', { type: 'income', categoryId: 'salary' }), item('br-food', 2000, 'BR'), item('ch-income', 2000, 'CH', { type: 'income', categoryId: 'salary', currency: 'CHF' }), item('ch-food', 6000, 'CH'), item('annual', 1200, 'CH', { frequency: 'annual' }), item('unknown', 300), item('ledger:purchase', 200, 'BR', { recordKind: 'actual', frequency: 'occasional', startDate: '2026-08-02' })] } })
test('country budgets reconcile, preserve actual/planned separation and do not infer from currency', () => {
 const state = fixture(), before = structuredClone(state)
 const br = buildMonthlyBudget({ ...state, budgetCountry: 'BR' })
 const ch = buildMonthlyBudget({ ...state, budgetCountry: 'CH' })
 const unknown = buildMonthlyBudget({ ...state, budgetCountry: 'unspecified' })
 const all = buildMonthlyBudget(state)
 assert.equal(br.planned.balance, 3000)
 assert.equal(ch.planned.income, 10000)
 assert.equal(ch.planned.expenses, 6100)
 assert.equal(ch.planned.balance, 3900)
 assert.equal(ch.actual.expenses, 200)
 assert.equal(br.actual.count, 0)
 assert.equal(unknown.planned.expenses, 300)
 assert.equal(all.planned.balance, br.planned.balance + ch.planned.balance + unknown.planned.balance)
 assert.equal(buildBudgetYear({ ...state, budgetCountry: 'CH' }, 2026).annual.planned.balance, 3900 * 12)
 assert.deepEqual(state, before)
})
test('country persists through storage and reimport, ledger country overrides item metadata', () => {
 const state = fixture()
 assert.equal(sanitizeCashFlowItem(state.cashFlow.items[0]).country, 'BR')
 assert.equal(sanitizeCashFlowItem({ ...state.cashFlow.items[0], country: '<script>' }).country, undefined)
 assert.equal(sanitizeLedger(state.cashFlow.ledger).accounts[0].country, 'CH')
 assert.equal(budgetItemCountry(state.cashFlow.items.at(-1), state), 'CH')
 assert.equal(mergeStatementItem({ id: 'old', country: 'CH' }, { country: 'BR' }).country, 'CH')
})
test('country savings distinguishes deficits, incomplete plans and privacy', () => {
 const state = fixture()
 budgetCountryView.selected = 'BR'
 assert.match(renderBudgetPlannedBalance(budgetCountryState(state)), /3\.000,00/)
 assert.doesNotMatch(renderBudgetPlannedBalance(budgetCountryState({ ...state, valuesHidden: true })), /3\.000,00|5\.000,00/)
 state.cashFlow.items[0].amount = 1000
 assert.match(renderBudgetPlannedBalance(budgetCountryState(state)), /Falta prevista/)
 state.cashFlow.items = state.cashFlow.items.filter(row => row.id !== 'br-income')
 assert.match(renderBudgetPlannedBalance(budgetCountryState(state)), /Planejamento incompleto/)
 budgetCountryView.selected = 'all'
})
test('expense matching never crosses country boundaries', () => {
 const state = fixture()
 state.cashFlow.items = [item('plan-br', 100, 'BR'), item('plan-ch', 100, 'CH'), item('real-ch', 30, 'CH', { recordKind: 'actual', frequency: 'occasional', startDate: '2026-08-02' })]
 const result = buildMonthlyBudget({ ...state, budgetCountry: 'CH' })
 assert.equal(result.convertedItems.find(row => row.id === 'real-ch').plannedExpenseLink.id, 'plan-ch')
})

test('imported account assignment persists and overrides items without guessing their currency', () => {
 const state = fixture()
 state.cashFlow.items.push(item('imported', 90, 'BR', { statementAccount: 'Swiss account', source: 'txt', recordKind: 'actual', frequency: 'occasional', startDate: '2026-08-02' }))
 state.cashFlow.statementAccountCountries = { 'Swiss account': 'CH', invalid: '<script>' }
 const restored = sanitizeCashFlow(state.cashFlow, 'BRL')
 assert.deepEqual(restored.statementAccountCountries, { 'Swiss account': 'CH' })
 state.cashFlow = restored
 assert.equal(budgetItemCountry(restored.items.find(row => row.id === 'imported'), state), 'CH')
 assert.equal(buildMonthlyBudget({ ...state, budgetCountry: 'CH' }).actual.expenses, 290)
 assert.match(renderBudgetCountrySettings(state), /Definir país das contas importadas/)
 assert.match(renderBudgetCountry(state), /data-budget-country/)
 assert.doesNotMatch(renderBudgetCountry(state), /Definir país das contas importadas/)
 delete state.cashFlow.statementAccountCountries['Swiss account']
 assert.equal(budgetItemCountry(restored.items.find(row => row.id === 'imported'), state), 'BR')
})
