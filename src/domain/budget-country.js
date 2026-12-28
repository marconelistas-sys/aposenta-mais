// Country is explicit metadata, never inferred from currency or nationality.
export const budgetCountries = Object.freeze({ BR: 'Brasil', CH: 'Suíça', DE: 'Alemanha', AT: 'Áustria', BE: 'Bélgica', CA: 'Canadá', ES: 'Espanha', US: 'Estados Unidos', FR: 'França', IT: 'Itália', LU: 'Luxemburgo', NL: 'Países Baixos', PT: 'Portugal', GB: 'Reino Unido', other: 'Outro país', unspecified: 'País não informado' })
export const validBudgetCountry = value => Object.hasOwn(budgetCountries, value)

// Countries offered in the budget filter. A preference of the person: hiding a
// country never changes its records, which still count in "Todos os países".
export const defaultBudgetFilterCountries = Object.freeze(['BR', 'CH'])
export function sanitizeBudgetFilterCountries(value) {
  const chosen = Array.isArray(value) ? Object.keys(budgetCountries).filter(code => value.includes(code)) : []
  return chosen.length ? chosen : [...defaultBudgetFilterCountries]
}

// Plan currency that follows the country chosen in the filter. Other countries
// and "Todos os países" keep the current currency.
const filterCurrencies = Object.freeze({ CH: 'CHF', BR: 'BRL' })
export function budgetFilterCurrency(country, state) {
  if (state.budgetCurrencyByCountry === false || !Object.hasOwn(filterCurrencies, country)) return null
  return filterCurrencies[country] === state.currency ? null : filterCurrencies[country]
}
export function budgetItemCountry(item, state) {
  if (item.id?.startsWith('ledger:')) {
    const movement = state.cashFlow.ledger?.movements?.find(row => `ledger:${row.id}` === item.id)
    const account = state.cashFlow.ledger?.accounts?.find(row => row.id === movement?.accountId)
    return validBudgetCountry(account?.country) ? account.country : 'unspecified'
  }
  const accountCountry = state.cashFlow.statementAccountCountries?.[item.statementAccount]
  return validBudgetCountry(accountCountry) ? accountCountry : validBudgetCountry(item.country) ? item.country : 'unspecified'
}
