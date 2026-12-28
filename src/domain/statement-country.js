import { budgetCountries } from './budget-country.js'
import { statementAccount } from './own-transfers.js'

// Country of the bank that issued a statement, from the account identifier the
// parsers store in each entry. Never inferred from currency or description.
const prefixes = Object.freeze({ BB: 'BR', Ourocard: 'BR', Inter: 'BR', Rendimento: 'BR', funpresp: 'BR', bvk: 'CH', Yuh: 'CH', Swissquote: 'CH' })
// BANKID of Brazilian OFX files (COMPE code). Other numeric ids stay unknown.
const brazilianBanks = new Set(['001', '033', '041', '070', '077', '104', '197', '208', '212', '237', '260', '290', '323', '336', '341', '380', '422', '633', '655', '748', '756'])

const fromPrefix = value => {
  const prefix = String(value || '').split(':')[0]
  return String(value || '').includes(':') && Object.hasOwn(prefixes, prefix) ? prefixes[prefix] : null
}

export function statementAccountCountry(account) {
  const value = String(account || '').trim()
  const iban = value.replace(/\s/g, '').match(/^([A-Z]{2})\d{2}[A-Z0-9]{10,30}$/)
  if (iban) return Object.hasOwn(budgetCountries, iban[1]) ? iban[1] : null
  const ofx = value.match(/^0?(\d{3}):./)
  if (ofx) return brazilianBanks.has(ofx[1]) ? 'BR' : null
  return fromPrefix(value)
}

export function statementItemCountry(item) {
  if (item?.source !== 'txt' && item?.imported !== true) return null
  return statementAccountCountry(statementAccount(item)) || fromPrefix(item.statementReference)
}
