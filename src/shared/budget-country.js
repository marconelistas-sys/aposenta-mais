import { budgetCountries } from '../domain/budget-country.js'
export const budgetCountryView = { selected: 'all' }
export const budgetCountryState = state => ({ ...state, budgetCountry: budgetCountryView.selected })
export function budgetCountryField(selected = 'unspecified') {
  return `<label class="form-field"><span>País do orçamento</span><select name="country">${Object.entries(budgetCountries).map(([key, label]) => `<option value="${key}" ${selected === key ? 'selected' : ''}>${label}</option>`).join('')}</select><small>Informe o país da conta ou do planejamento. A moeda não determina o país.</small></label>`
}
