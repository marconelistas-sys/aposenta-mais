// Bloco "Limite de despesas" do Panorama, aba Fluxo e gastos
// (docs/product/limite-despesas.md). Só na tela: não entra no PDF nem na
// numeração dos capítulos. Lê report.spendingLimit (src/domain/spending-limit.js).
import { spendingLimitSettings } from '../../domain/spending-limit.js'
import { escapeHtml as e, formatMonth } from '../../shared/formatters.js'
import { emptyState, statusBadge } from './report-charts.js'
import { formatReportMoney, formatReportPercent } from './report-text.js'

export const spendingLimitId = 'limite-despesas'
const limitText = formatReportPercent(spendingLimitSettings.limit)
const limitPercent = spendingLimitSettings.limit * 100
const badges = { within: ['ok', 'Dentro do limite'], near: ['info', 'Perto do limite'], above: ['attention', 'Acima do limite'], 'over-income': ['risk', 'Acima da renda'] }

// Percent of the income in words. A value that rounds onto the boundary it has
// not reached (or has just crossed) says so, instead of contradicting the status.
export function spendingLimitUsageText({ usage, status }) {
  const shown = formatReportPercent(usage)
  const boundary = { within: spendingLimitSettings.near, near: spendingLimitSettings.limit, above: spendingLimitSettings.limit, 'over-income': 1 }[status]
  if (shown !== formatReportPercent(boundary) || Math.abs(usage - boundary) < 1e-9) return `${shown} da renda`
  return `${usage < boundary ? 'quase' : 'pouco mais de'} ${shown} da renda`
}

function bar(usage) {
  const width = Math.min(100, Math.max(0, usage * 100))
  const round = value => Number(value.toFixed(2))
  const over = width > limitPercent ? `<span class="spending-limit__over" style="left:${limitPercent}%;width:${round(width - limitPercent)}%"></span>` : ''
  return `<div class="spending-limit__bar" aria-hidden="true"><div class="spending-limit__track"><span class="spending-limit__fill" style="width:${round(Math.min(width, limitPercent))}%"></span>${over}<span class="spending-limit__mark" style="left:${limitPercent}%"></span></div><div class="spending-limit__scale"><span>0%</span><span class="spending-limit__scale-limit" style="left:${limitPercent}%">limite ${limitText}</span><span>100% da renda</span></div></div>`
}

const list = (title, rows, note = '') => `<div class="spending-limit__block"><h3 class="report-subtitle">${title}</h3><ul class="spending-limit__list">${rows.map(([name, value, className = '']) => `<li${className ? ` class="${className}"` : ''}><span>${name}</span> <span class="spending-limit__value">${value}</span></li>`).join('')}</ul>${note ? `<p class="report-note">${note}</p>` : ''}</div>`

const partLabels = {
  plan: ['O plano já passava do limite', 'O plano ficava abaixo do limite'],
  spending: ['Gastos acima do planejado', 'Gastos abaixo do planejado'],
  income: ['Renda abaixo da planejada', 'Renda acima da planejada']
}

function explanation(limit, money) {
  const signed = value => money(value, { signed: true })
  const parts = Object.keys(partLabels).filter(key => limit.parts[key] !== 0).map(key => [partLabels[key][limit.parts[key] > 0 ? 0 : 1], signed(limit.parts[key])])
  const origin = list('De onde vem o excesso', [...parts, ['Excesso', signed(limit.excess), 'spending-limit__total']])
  if (!limit.over.length) return origin
  const enough = limit.over.filter(row => row.enough)
  const note = enough.length
    ? `Voltar ${enough.map(row => e(row.category)).join(' ou ')} ao planejado bastaria para ficar no limite.`
    : `Nenhuma categoria cobre o excesso sozinha. Se todas voltassem ao planejado, o uso seria de ${e(spendingLimitUsageText({ usage: limit.usageIfOverReturned, status: limit.usageIfOverReturned > spendingLimitSettings.limit ? 'above' : 'near' }))}.`
  const rows = limit.over.map(row => [`${e(row.category)}${row.unplanned ? ' <small>sem planejado</small>' : ''}`, signed(row.excess)])
  if (limit.below.count) rows.push([`Abaixo do planejado em ${limit.below.count} ${limit.below.count === 1 ? 'categoria' : 'categorias'}`, signed(limit.below.amount), 'spending-limit__offset'])
  return origin + list('Categorias acima do planejado', rows, note)
}

// A difference of cents never reads as zero.
const differenceText = (limit, money) => limit.excess !== 0 && Math.abs(limit.excess) < 0.5 ? `menos de ${money(1)}` : money(Math.abs(limit.excess))

function headline(limit, money) {
  const usage = e(spendingLimitUsageText(limit))
  const difference = differenceText(limit, money)
  if (limit.status === 'over-income') return `As despesas passaram da renda: usam ${usage}.`
  if (limit.excess > 0) return `As despesas usam ${usage}, ${difference} acima do seu limite.`
  if (limit.excess === 0) return `As despesas usam ${usage}, exatamente o seu limite.`
  return `As despesas usam ${usage}. Restam ${difference} até o seu limite.`
}

function basisNotes(limit) {
  const count = limit.months.length
  const monthsText = `${count} ${count === 1 ? 'mês realizado' : 'meses realizados'}`
  return [
    limit.basis === 'planned' ? 'Pelo plano do ano. Ainda não há meses realizados completos.' : count <= 2 ? `Só ${monthsText}: uma conta anual pode distorcer o resultado.` : `Base: ${monthsText} no ano.`,
    limit.currentMonth && `Inclui ${e(formatMonth(limit.currentMonth))}, em andamento. O resultado ainda pode mudar.`,
    'A previdência fica fora, como poupança.',
    limit.debt > 0 && 'Parcelas de dívidas e consórcios contam como despesa, mesmo quando parte vira patrimônio.'
  ].filter(Boolean).join(' ')
}

export function spendingLimitSection(report) {
  const limit = report.spendingLimit
  const open = body => `<section class="report-chapter report-chapter--limit report-screen-only" id="${spendingLimitId}" data-spending-limit aria-labelledby="spending-limit-title"><header class="report-chapter__header"><h2 id="spending-limit-title" tabindex="-1">Limite de despesas: ${limitText} da renda</h2></header>${body}</section>`
  if (!limit) return open(emptyState('Não foi possível calcular o limite com os dados atuais.'))
  if (limit.status === 'unavailable') return open(emptyState('Sem receita no período. Cadastre as receitas para medir o limite.'))
  const money = (value, options) => e(formatReportMoney(value, report.meta.currency, options))
  const exceeded = limit.excess > 0
  const facts = [['Usado', money(limit.consumption)], ['Limite', money(limit.limitAmount)], [exceeded ? 'Excesso' : 'Folga', differenceText(limit, money)]]
  const detail = !exceeded ? ''
    : limit.parts ? explanation(limit, money)
      : list('Maiores gastos', limit.largest.map(row => [e(row.category), `${money(row.amount)} <small>${e(formatReportPercent(row.share))} da renda</small>`]), 'Peso não é excesso: o limite vale para o total.')
  return open(`<p>${statusBadge(...badges[limit.status])}</p><p class="report-headline">${headline(limit, money)}</p>${bar(limit.usage)}<dl class="spending-limit__facts">${facts.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl><p class="report-note">${basisNotes(limit)}</p>${detail ? `<div class="spending-limit__detail">${detail}</div>` : ''}<p class="report-note">Este limite é mais rígido que a poupança de 20% do Sumário e a meta padrão de 25% do Pulso. <a class="report-inline-link" href="/orcamento?aba=categorias" data-route>Ver categorias do orçamento</a></p>`)
}
