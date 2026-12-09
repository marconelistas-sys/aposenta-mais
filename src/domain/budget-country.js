// Country is explicit metadata, never inferred from currency or nationality.
export const budgetCountries = Object.freeze({ BR: 'Brasil', CH: 'Suíça', DE: 'Alemanha', AT: 'Áustria', BE: 'Bélgica', CA: 'Canadá', ES: 'Espanha', US: 'Estados Unidos', FR: 'França', IT: 'Itália', LU: 'Luxemburgo', NL: 'Países Baixos', PT: 'Portugal', GB: 'Reino Unido', other: 'Outro país', unspecified: 'País não informado' })
export const validBudgetCountry = value => Object.hasOwn(budgetCountries, value)
export function budgetItemCountry(item, state) {
  if (item.id?.startsWith('ledger:')) {
    const movement = state.cashFlow.ledger?.movements?.find(row => `ledger:${row.id}` === item.id)
    const account = state.cashFlow.ledger?.accounts?.find(row => row.id === movement?.accountId)
    return validBudgetCountry(account?.country) ? account.country : 'unspecified'
  }
  const accountCountry = state.cashFlow.statementAccountCountries?.[item.statementAccount]
  return validBudgetCountry(accountCountry) ? accountCountry : validBudgetCountry(item.country) ? item.country : 'unspecified'
}
