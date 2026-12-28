import test from 'node:test'
import assert from 'node:assert/strict'
import { budgetFilterCurrency, sanitizeBudgetFilterCountries } from '../src/domain/budget-country.js'
import { resetState, setBudgetFilterCountry, state, toggleBudgetCurrencyByCountry, updateCashFlow } from '../src/app/state.js'
import { sanitizeStoredState } from '../src/app/state-storage.js'
import { renderBudgetCountry, renderBudgetCountrySettings } from '../src/features/cash-flow/budget-country.js'
import { renderProfile } from '../src/features/profile/profile.js'

const options = html => [...html.matchAll(/<option value="([^"]+)"/g)].map(match => match[1])

test.beforeEach(() => resetState())

test('the filter offers Brazil and Switzerland by default, also for plans saved before the preference', () => {
  assert.deepEqual(options(renderBudgetCountry(state)), ['all', 'BR', 'CH'])
  const old = sanitizeStoredState({ plan: {} })
  assert.deepEqual(old.budgetFilterCountries, ['BR', 'CH'])
  assert.equal(old.budgetCurrencyByCountry, true)
})

test('countries can be added and removed, the last one stays, and invalid codes are dropped', () => {
  setBudgetFilterCountry('DE', true)
  assert.deepEqual(options(renderBudgetCountry(state)), ['all', 'BR', 'CH', 'DE'])
  setBudgetFilterCountry('DE', false)
  setBudgetFilterCountry('BR', false)
  assert.throws(() => setBudgetFilterCountry('CH', false), /pelo menos um país/)
  assert.throws(() => setBudgetFilterCountry('XX', true), RangeError)
  assert.deepEqual(state.budgetFilterCountries, ['CH'])
  assert.deepEqual(sanitizeBudgetFilterCountries(['<script>', 'PT', 'PT']), ['PT'])
  assert.deepEqual(sanitizeBudgetFilterCountries([]), ['BR', 'CH'])
})

test('preferences survive saving and loading', () => {
  setBudgetFilterCountry('PT', true)
  toggleBudgetCurrencyByCountry()
  const restored = sanitizeStoredState(JSON.parse(JSON.stringify(state)))
  assert.deepEqual(restored.budgetFilterCountries, ['BR', 'CH', 'PT'])
  assert.equal(restored.budgetCurrencyByCountry, false)
})

test('Switzerland asks for CHF and Brazil for BRL only while the option is on', () => {
  assert.equal(budgetFilterCurrency('CH', { currency: 'BRL' }), 'CHF')
  assert.equal(budgetFilterCurrency('BR', { currency: 'CHF' }), 'BRL')
  assert.equal(budgetFilterCurrency('CH', { currency: 'CHF' }), null)
  for (const country of ['all', 'DE', 'unspecified', 'toString']) assert.equal(budgetFilterCurrency(country, { currency: 'EUR' }), null)
  assert.equal(budgetFilterCurrency('CH', { currency: 'BRL', budgetCurrencyByCountry: false }), null)
})

test('entries of countries outside the filter are announced instead of disappearing', () => {
  const item = (id, country) => ({ id, description: id, country, type: 'expense', categoryId: 'groceries', amount: 10, currency: 'BRL', frequency: 'monthly', recordKind: 'planned' })
  updateCashFlow({ annualGoals: [], commitments: [], consortia: [], items: [item('a', 'BR'), item('b', 'DE')] })
  assert.match(renderBudgetCountrySettings(state), /1 lançamento deste mês é de um país fora do filtro/)
  setBudgetFilterCountry('DE', true)
  assert.doesNotMatch(renderBudgetCountrySettings(state), /data-budget-country-outside/)
})

test('the profile shows the countries and the currency switch as saved', () => {
  toggleBudgetCurrencyByCountry()
  const html = renderProfile()
  assert.match(html, /data-budget-filter-country="CH" checked/)
  assert.doesNotMatch(html, /data-budget-filter-country="DE" checked/)
  assert.match(html, /aria-checked="false"[^>]*data-budget-currency-by-country/)
})
