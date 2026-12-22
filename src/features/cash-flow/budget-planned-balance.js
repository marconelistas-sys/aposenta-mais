import { buildBudgetPlannedBalance } from '../../domain/budget-planned-balance.js'
import { budgetCountries } from '../../domain/budget-country.js'
import { categoryById } from '../../data/cash-flow-categories.js'
import { escapeHtml, formatMonth, privateCurrency } from '../../shared/formatters.js'
import { entryLink } from '../../shared/budget-category-entries.js'

export const budgetPlannedBalanceView = { categoryId: 'all' }
export function resetBudgetPlannedBalance() { budgetPlannedBalanceView.categoryId = 'all' }
const percent = value => new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 }).format(value)
const countryName = state => budgetCountries[state.budgetCountry] || 'Todos os países'
const signed = (value, money) => `${value < 0 ? '−' : value > 0 ? '+' : ''}${money(Math.abs(value))}`
const reviewLink = '<button type="button" class="budget-category-entry-link" data-review-month-records="planned" data-keep-budget-country>Revisar planejados</button>'

function summary(data, money) {
  const labels = { surplus: 'Sobra prevista no fim do mês', deficit: 'Falta prevista no fim do mês', balanced: 'Orçamento equilibrado', incomplete: 'Planejamento incompleto' }
  const value = data.complete ? money(Math.abs(data.balance)) : 'Complete o planejamento'
  const message = data.status === 'surplus'
    ? 'Esta é a margem para gastos adicionais ou para poupar, após cumprir todas as despesas e provisões planejadas.'
    : data.status === 'deficit'
      ? 'As despesas planejadas superam as receitas. Revise os valores para fechar o mês sem déficit.'
      : data.status === 'balanced'
        ? 'As receitas cobrem exatamente as despesas planejadas. Não há margem para gastos adicionais.'
        : 'Cadastre receitas e despesas planejadas neste país e mês para estimar quanto poderá sobrar.'
  return `<section class="panel planned-balance-summary" aria-label="Resultado mensal planejado" data-planned-balance-status="${data.status}">
    <div class="planned-balance-result"><h3>${labels[data.status]}</h3><strong class="money-value" data-planned-balance-total>${value}</strong><p>${message}</p></div>
    <dl class="planned-balance-equation" aria-label="Receitas menos despesas igual ao resultado do mês">
      <div><dt>Receitas planejadas</dt><dd data-planned-balance-income>${money(data.income)}</dd></div>
      <div><dt>− Despesas e provisões planejadas</dt><dd data-planned-balance-expenses>${money(data.expenses)}</dd></div>
      <div class="planned-balance-equation-total"><dt>= ${data.complete ? 'Resultado planejado' : 'Resultado parcial'}</dt><dd>${signed(data.balance, money)}</dd></div>
    </dl>
    ${!data.complete ? `<p class="planned-balance-incomplete">${data.income === 0 ? 'Não há receita planejada com valor positivo neste recorte.' : 'Faltam despesas planejadas neste recorte.'} ${reviewLink}</p>` : ''}
  </section>`
}

function allocation(data, money) {
  if (data.expenseRatio === null) return ''
  const covered = Math.min(100, data.expenseRatio * 100)
  return `<section class="panel planned-balance-allocation" aria-labelledby="planned-allocation-title"><div><h3 id="planned-allocation-title">Como a renda está comprometida</h3><p>${percent(data.expenseRatio)} das receitas cobrem despesas e provisões.</p></div><div class="planned-balance-track" aria-hidden="true"><span style="width:${covered}%"></span></div><p>${data.balance < 0 ? `Faltam ${money(-data.balance)} para cobrir o planejado.` : `${money(data.balance)} de margem após o planejado.`}</p></section>`
}

function categoryOptions(data, state, categoryId) {
  const options = ['<option value="all">Todas as categorias</option>']
  if (categoryId !== 'all' && !data.categories.some(group => group.categoryId === categoryId)) {
    const name = categoryById(categoryId, state.customCategories)?.name || 'Categoria selecionada'
    options.push(`<option value="${escapeHtml(categoryId)}" selected>${escapeHtml(name)} (sem planejado)</option>`)
  }
  for (const [type, label] of [['income', 'Receitas'], ['expense', 'Despesas']]) {
    const groups = data.categories.filter(group => group.type === type)
    if (groups.length) options.push(`<optgroup label="${label}">${groups.map(group => `<option value="${escapeHtml(group.categoryId)}" ${categoryId === group.categoryId ? 'selected' : ''}>${escapeHtml(group.category)}</option>`).join('')}</optgroup>`)
  }
  return options.join('')
}

function composition(data, state, money, categoryId) {
  const rows = data.selected.map(group => `<details class="planned-balance-category" data-planned-balance-category="${escapeHtml(group.categoryId)}"><summary><span class="planned-balance-chevron" aria-hidden="true">›</span><span class="planned-balance-category-name">${escapeHtml(group.category)}<small>${group.type === 'income' ? 'Receita planejada' : 'Despesa planejada'} · ${group.entries.length} lançamento(s)</small></span><strong>${signed(group.impact, money)}</strong></summary><ul>${group.entries.map(entry => `<li><span>${entryLink(entry, state)}<small>${entry.frequency === 'annual' ? 'Provisão mensal: valor anual dividido por 12' : entry.frequency === 'occasional' ? 'Eventual neste mês' : 'Mensal'}${entry.currency !== state.currency ? ` · Convertido de ${escapeHtml(entry.currency)}` : ''}</small></span><strong>${money(entry.displayAmount)}</strong></li>`).join('')}</ul></details>`).join('')
  const filtered = categoryId !== 'all'
  return `<section class="panel planned-balance-composition" aria-labelledby="planned-composition-title"><header><div><h3 id="planned-composition-title">Composição por categoria</h3><p>Veja como cada categoria contribui para a sobra do mês.</p></div><label class="form-field"><span>Analisar categoria</span><select data-planned-balance-category-filter aria-describedby="planned-category-help">${categoryOptions(data, state, categoryId)}</select></label></header>
    <p id="planned-category-help" class="planned-balance-help">O filtro de categoria altera apenas a composição abaixo. A sobra total mantém todas as receitas e despesas do país e mês selecionados.</p>
    <p role="status" class="planned-balance-selection">${filtered ? `Impacto da categoria no saldo: <strong>${signed(data.impact, money)}</strong>. <button type="button" class="budget-category-entry-link" data-planned-balance-clear>Ver todas as categorias</button>` : `${data.categories.length} categorias no planejamento. Receitas somam e despesas reduzem a sobra.`}</p>
    ${rows || '<p class="planned-balance-empty">Nenhum planejado nesta categoria para este mês e país.</p>'}
  </section>`
}

export function renderBudgetPlannedBalance(state) {
  const heading = `<header class="planned-balance-heading"><p class="eyebrow">SE O ORÇAMENTO FOR CUMPRIDO</p><h2>Quanto deve sobrar no fim do mês?</h2><p>${escapeHtml(formatMonth(state.cashFlow.referenceMonth))} · ${escapeHtml(countryName(state))} · ${escapeHtml(state.currency)}</p><p>Antecipe o resultado com base apenas nas receitas e despesas planejadas.</p></header>`
  const wrap = content => `<section class="planned-balance" data-budget-planned-balance>${heading}${content}</section>`
  if (state.valuesHidden) return wrap('<div class="panel planned-balance-empty"><h3>Valores ocultos</h3><p>Exiba os valores para consultar a sobra prevista e sua composição.</p></div>')
  const categoryId = budgetPlannedBalanceView.categoryId
  const data = buildBudgetPlannedBalance(state, { categoryId })
  const money = value => privateCurrency(value, false, true, state.currency)
  if (data.status === 'empty') return wrap(`${data.undatedCount ? '<p class="planned-balance-notices">Há planejados eventuais sem data. Defina o mês do lançamento para incluí-los na previsão.</p>' : ''}<div class="panel planned-balance-empty"><h3>Planeje receitas e despesas para estimar a sobra</h3><p>Nenhum lançamento planejado para este mês e país. Os realizados não entram nesta previsão.</p><button type="button" class="button button--primary" data-new-cash-item data-new-cash-item-kind="planned">Planejar o mês</button></div>`)
  const notices = `${data.hasUnspecifiedCountry ? '<p>Há planejados sem país informado. Eles entram em Todos os países e País não informado.</p>' : ''}${data.undatedCount ? '<p>Há planejados eventuais sem data. Defina o mês do lançamento para incluí-los na previsão.</p>' : ''}`
  const method = `<details class="budget-overview-method planned-balance-method"><summary>Como calculamos a sobra</summary><p>Receitas planejadas menos despesas planejadas do mês, respeitando a vigência de cada lançamento. Valores anuais entram como provisão mensal, divididos por 12. Metas anuais, compromissos do calendário e parcelas de consórcios seguem as mesmas regras das demais abas do orçamento. Eventuais só entram no mês informado. Frações de centavo são distribuídas entre categorias e lançamentos para manter os totais consistentes.</p><p>Todos os valores estão em ${escapeHtml(state.currency)}, pelo câmbio atual do aplicativo${state.exchangeRates.date ? ` de ${escapeHtml(state.exchangeRates.date)}` : ''}. O país vem do planejamento ou da conta, independentemente da moeda. Registros sem país ficam em País não informado.</p><p>A sobra é o resultado do mês após as provisões, sem saldo bancário inicial. Não representa dinheiro disponível hoje. Realizados, rendimentos projetados, aportes de investimento e transferências próprias ficam fora desta previsão, exceto tarifas identificadas. A previdência paga pelo orçamento entra nas despesas. Descontos em folha ou aportes externos seguem a configuração abaixo. Reservas e aportes da projeção patrimonial não são descontados novamente.</p></details>`
  return wrap(`${summary(data, money)}${allocation(data, money)}${notices ? `<div class="planned-balance-notices">${notices}</div>` : ''}${composition(data, state, money, categoryId)}${method}<p class="planned-balance-links">${reviewLink}<a href="/orcamento?aba=resumo" data-route>Conferir o realizado do mês</a></p>`)
}

export function bindBudgetPlannedBalanceInteractions(root, getState) {
  const refresh = () => {
    const container = root.querySelector('[data-budget-planned-balance]')
    if (!container) return
    container.outerHTML = renderBudgetPlannedBalance(getState())
    root.querySelector('[data-planned-balance-category-filter]')?.focus({ preventScroll: true })
  }
  root.addEventListener('change', event => {
    const control = event.target.closest('[data-planned-balance-category-filter]')
    if (!control) return
    budgetPlannedBalanceView.categoryId = control.value
    refresh()
  })
  root.addEventListener('click', event => {
    if (!event.target.closest('[data-planned-balance-clear]')) return
    resetBudgetPlannedBalance()
    refresh()
  })
}
