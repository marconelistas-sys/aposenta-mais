import { totalBudgetEntries } from '../../domain/monthly-budget.js'
import { formatMonth, privateCurrency } from '../../shared/formatters.js'

const kinds = { planned: { label: 'Planejado', empty: 'Nada planejado' }, actual: { label: 'Realizado', empty: 'Nada lançado' } }
const reasons = { outsideMonth: 'fora do mês', undated: 'sem data', outsideBudget: 'fora do orçamento' }

function excludedNote({ count, ...byReason }) {
  if (!count) return ''
  const found = Object.keys(reasons).filter(key => byReason[key])
  const detail = found.length === 1 ? reasons[found[0]] : found.map(key => `${byReason[key]} ${reasons[key]}`).join(', ')
  return `<p data-budget-total-excluded>${count === 1 ? '1 lançamento da lista não entra' : `${count} lançamentos da lista não entram`} na soma: ${detail}.</p>`
}

// Total of the filtered list, in the reference month and the overview currency.
// Planned and actual are separate columns and are never added to each other.
// Not a live region: the result count above the list already announces changes.
export function renderBudgetListTotal(items, filters, { month, currency, valuesHidden }) {
  if (!items.length) return ''
  const totals = totalBudgetEntries(items)
  const included = items.filter(item => item.isIncluded)
  const title = `em ${formatMonth(month)}`
  if (!included.length) return `<div class="budget-list-total" data-budget-list-total><div class="budget-list-total__notes"><p><strong>Nada a somar ${title}.</strong></p>${excludedNote(totals.excluded)}</div></div>`

  const has = (type, kind) => included.some(item => item.type === type && (!kind || item.recordKind === kind))
  const columns = filters.recordKind === 'all' ? ['planned', 'actual'] : [filters.recordKind]
  const amount = (type, metric) => kind => has(type, kind) ? privateCurrency(totals[kind][metric], valuesHidden, true, currency) : null
  const balance = kind => {
    if (!totals[kind].count) return null
    // Rounds first, so a leftover of a fraction of a cent is zero and not negative.
    const value = Math.round(totals[kind].balance * 100) / 100 || 0
    if (valuesHidden || value >= 0) return privateCurrency(value, valuesHidden, true, currency)
    return `<span data-tone="unfavorable">−${privateCurrency(-value, false, true, currency)}</span>`
  }
  const rows = [
    has('income') && ['income', 'Receitas', amount('income', 'income')],
    has('expense') && ['expenses', 'Despesas', amount('expense', 'expenses')],
    has('income') && has('expense') && ['balance', 'Saldo da lista', balance]
  ].filter(Boolean)

  // Explicit roles: on phones the rows become flex boxes, which can drop table semantics.
  return `<div class="budget-list-total" data-budget-list-total>
      <table role="table">
        <caption>Total da lista ${title}</caption>
        <thead role="rowgroup"><tr role="row"><td role="cell"></td>${columns.map(kind => `<th role="columnheader" scope="col">${kinds[kind].label}</th>`).join('')}</tr></thead>
        <tbody role="rowgroup">${rows.map(([key, label, value]) => `<tr role="row" data-budget-total-row="${key}"><th role="rowheader" scope="row">${label}</th>${columns.map(kind => `<td role="cell" data-kind="${kind}" data-label="${kinds[kind].label}">${value(kind) ?? `<span class="budget-list-total__empty">${kinds[kind].empty}</span>`}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
      <div class="budget-list-total__notes"><p>Soma só o que conta neste mês, em ${currency}, a moeda da visão geral. Registros anuais entram com 1/12 do valor.</p>${excludedNote(totals.excluded)}</div>
    </div>`
}
