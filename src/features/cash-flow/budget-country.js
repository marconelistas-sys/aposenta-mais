import { budgetCountries, sanitizeBudgetFilterCountries } from '../../domain/budget-country.js'
import { statementAccountCountry } from '../../domain/statement-country.js'
import { budgetCountryView } from '../../shared/budget-country.js'
import { buildMonthlyBudget } from '../../domain/monthly-budget.js'
import { escapeHtml } from '../../shared/formatters.js'

export function renderBudgetCountry(state) {
  const selected = budgetCountryView.selected
  const countries = sanitizeBudgetFilterCountries(state.budgetFilterCountries)
  return `<section class="panel budget-country-context" data-budget-country-summary aria-label="País do orçamento">
    <label class="form-field"><span>País do orçamento</span><select data-budget-country><option value="all" ${selected === 'all' ? 'selected' : ''}>Todos os países</option>${countries.map(code => `<option value="${code}" ${selected === code ? 'selected' : ''}>${budgetCountries[code]}</option>`).join('')}</select></label>
    <p>Todas as abas, em ${escapeHtml(state.currency)}. <button type="button" class="budget-country-configure" data-configure-budget-countries>Configurar países</button></p>
  </section>`
}

export function renderBudgetCountrySettings(state) {
  const accounts = [...new Set(state.cashFlow.items.map(item => item.statementAccount).filter(Boolean))]
  const missing = buildMonthlyBudget({ ...state, budgetCountry: 'unspecified' })
  const countries = sanitizeBudgetFilterCountries(state.budgetFilterCountries)
  const { entries } = buildMonthlyBudget(state)
  const outside = [...entries.planned, ...entries.actual].filter(entry => !countries.includes(entry.country)).length
  return `<details class="panel disclosure budget-country-settings"><summary>País do planejamento e das contas</summary>
    <p>Lançamentos importados recebem o país do banco do extrato, quando ele é reconhecido pela conta. Nos demais, o país é informado por você. A moeda não determina o país. Para movimentos vinculados a Contas ou a uma conta importada com país definido, vale o país da conta. Provisões e registros sem país ficam em País não informado. Para filtrar por essa opção, inclua País não informado em Perfil e dados, Preferências.</p>
    ${outside ? `<p data-budget-country-outside>${outside === 1 ? '1 lançamento deste mês é de um país fora do filtro ou está sem país. Ele entra' : `${outside} lançamentos deste mês são de países fora do filtro ou estão sem país. Eles entram`} só em Todos os países.</p>` : ''}
    ${missing.planned.count || missing.actual.count ? '<p>Há registros deste mês sem país informado. Eles entram em Todos os países e, se estiver no filtro, em País não informado. Complete o país ao editar o lançamento ou a conta em Contas antes de usar esta estimativa.</p>' : ''}
    ${accounts.length ? `<details class="disclosure"><summary>Definir país das contas importadas</summary><p>A escolha vale para todos os lançamentos desta conta, inclusive novas importações. Para lançamentos sem conta identificada, edite o país no próprio lançamento.</p>${accounts.map(account => `<label class="form-field"><span>${escapeHtml(account)}</span><select data-statement-account-country="${escapeHtml(account)}"><option value="">Usar país de cada lançamento${statementAccountCountry(account) ? ` (banco: ${budgetCountries[statementAccountCountry(account)]})` : ''}</option>${Object.entries(budgetCountries).map(([code, name]) => `<option value="${code}" ${state.cashFlow.statementAccountCountries?.[account] === code ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`).join('')}</details>` : ''}
  </details>`
}
