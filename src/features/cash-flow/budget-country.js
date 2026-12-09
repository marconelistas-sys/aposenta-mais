import { budgetCountries } from '../../domain/budget-country.js'
import { budgetCountryView, budgetCountryState } from '../../shared/budget-country.js'
import { buildMonthlyBudget } from '../../domain/monthly-budget.js'
import { escapeHtml, privateCurrency } from '../../shared/formatters.js'

export function renderBudgetCountry(state) {
  const accounts = [...new Set(state.cashFlow.items.map(item => item.statementAccount).filter(Boolean))]
  const selected = budgetCountryView.selected
  const period = buildMonthlyBudget(budgetCountryState(state))
  const money = value => privateCurrency(value, state.valuesHidden, true, state.currency)
  const missing = buildMonthlyBudget({ ...state, budgetCountry: 'unspecified' })
  const hasIncome = period.records.planned.income > 0
  const hasExpenses = period.records.planned.expenses > 0
  const complete = hasIncome && hasExpenses
  const saving = state.valuesHidden ? 'Valores ocultos' : !complete ? 'Planejamento incompleto' : period.planned.balance < 0 ? `Déficit previsto: ${money(-period.planned.balance)}` : money(period.planned.balance)
  return `<section class="panel settings-card" data-budget-country-summary aria-labelledby="budget-country-title">
    <h2 id="budget-country-title">Quanto posso poupar neste mês?</h2>
    <label class="form-field"><span>País das contas e do planejamento</span><select data-budget-country><option value="all" ${selected === 'all' ? 'selected' : ''}>Todos os países</option>${Object.entries(budgetCountries).map(([code, name]) => `<option value="${code}" ${selected === code ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
    <p>O país filtra o resumo, as categorias, os lançamentos e o ano do orçamento. Todos os valores abaixo estão em ${state.currency}, convertidos pelo câmbio atual do aplicativo.</p>
    <dl class="budget-overview-cards"><div class="budget-overview-card"><dt>Receitas planejadas</dt><dd>${period.records.planned.income ? money(period.planned.income) : 'Sem receitas planejadas'}</dd></div><div class="budget-overview-card"><dt>Despesas planejadas</dt><dd>${period.records.planned.expenses ? money(period.planned.expenses) : 'Sem despesas planejadas'}</dd></div><div class="budget-overview-card"><dt>Poupança potencial após cumprir o orçamento</dt><dd data-country-saving>${saving}</dd></div></dl>
    <p>Receitas planejadas menos todas as despesas planejadas do mês. Valores anuais entram como provisão mensal. A sobra não é o saldo bancário nem um aporte já realizado. Transferências próprias e aplicações seguem as exclusões do orçamento.</p>
    ${!complete ? '<p>Cadastre receitas e despesas planejadas com o país correto para estimar a poupança. O realizado continua disponível nas abas abaixo.</p>' : ''}
    ${missing.planned.count || missing.actual.count ? '<p>Há registros deste mês sem país informado. Eles entram em Todos os países e País não informado. Complete o país ao editar o lançamento ou a conta em Contas antes de usar esta estimativa.</p>' : ''}
    ${accounts.length ? `<details class="disclosure"><summary>Definir país das contas importadas</summary><p>A escolha vale para todos os lançamentos desta conta, inclusive novas importações. Para lançamentos sem conta identificada, edite o país no próprio lançamento.</p>${accounts.map(account => `<label class="form-field"><span>${escapeHtml(account)}</span><select data-statement-account-country="${escapeHtml(account)}"><option value="">Usar país de cada lançamento</option>${Object.entries(budgetCountries).map(([code, name]) => `<option value="${code}" ${state.cashFlow.statementAccountCountries?.[account] === code ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`).join('')}</details>` : ''}
    <p>O país é informado por você, independentemente da moeda. Para movimentos vinculados a Contas ou a uma conta importada com país definido, vale o país da conta. Provisões e registros sem país ficam em País não informado.</p>
  </section>`
}
