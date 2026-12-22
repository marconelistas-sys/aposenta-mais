import { budgetCountries } from '../../domain/budget-country.js'
import { budgetCountryView } from '../../shared/budget-country.js'
import { buildMonthlyBudget } from '../../domain/monthly-budget.js'
import { escapeHtml } from '../../shared/formatters.js'

export function renderBudgetCountry(state) {
  const selected = budgetCountryView.selected
  return `<section class="panel budget-country-context" data-budget-country-summary aria-label="País do orçamento">
    <label class="form-field"><span>País do orçamento</span><select data-budget-country><option value="all" ${selected === 'all' ? 'selected' : ''}>Todos os países</option>${Object.entries(budgetCountries).map(([code, name]) => `<option value="${code}" ${selected === code ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
    <p>Todas as abas · Valores em ${escapeHtml(state.currency)}.</p>
  </section>`
}

export function renderBudgetCountrySettings(state) {
  const accounts = [...new Set(state.cashFlow.items.map(item => item.statementAccount).filter(Boolean))]
  const missing = buildMonthlyBudget({ ...state, budgetCountry: 'unspecified' })
  return `<details class="panel disclosure budget-country-settings"><summary>País do planejamento e das contas</summary>
    <p>O país é informado por você, independentemente da moeda. Para movimentos vinculados a Contas ou a uma conta importada com país definido, vale o país da conta. Provisões e registros sem país ficam em País não informado.</p>
    ${missing.planned.count || missing.actual.count ? '<p>Há registros deste mês sem país informado. Eles entram em Todos os países e País não informado. Complete o país ao editar o lançamento ou a conta em Contas antes de usar esta estimativa.</p>' : ''}
    ${accounts.length ? `<details class="disclosure"><summary>Definir país das contas importadas</summary><p>A escolha vale para todos os lançamentos desta conta, inclusive novas importações. Para lançamentos sem conta identificada, edite o país no próprio lançamento.</p>${accounts.map(account => `<label class="form-field"><span>${escapeHtml(account)}</span><select data-statement-account-country="${escapeHtml(account)}"><option value="">Usar país de cada lançamento</option>${Object.entries(budgetCountries).map(([code, name]) => `<option value="${code}" ${state.cashFlow.statementAccountCountries?.[account] === code ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`).join('')}</details>` : ''}
  </details>`
}
