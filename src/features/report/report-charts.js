// Gráficos do Relatório financeiro. Funções puras que devolvem HTML/SVG
// estático, sem bibliotecas e sem <details>, para servir à tela e à impressão.
// Projeções usam interpolação monotônica. Históricos ligam registros por retas.
// Rótulos e valores são texto HTML; as marcas coloridas ficam aria-hidden e o
// conteúdo segue legível em tabela ou legenda (nunca só pela cor).
import { escapeHtml, formatCompactCurrency } from '../../shared/formatters.js'
import { planningChartLine } from '../../shared/planning-chart.js'
import { formatReportMoney, formatReportPercent, formatReportPoints, isMoneyMasked, maskedMoney, minusSign } from './report-text.js'

const finite = Number.isFinite
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const pct = value => `${Number(clamp(value, 0, 100).toFixed(3))}%`
const round = value => Number(value.toFixed(2))
export const categorySlots = 5

// State presentation: icon + label + tone, never colour alone.
export const statusMeta = Object.freeze({
  ok: { label: 'Ok', icon: '✓' },
  attention: { label: 'Atenção', icon: '!' },
  risk: { label: 'Risco', icon: '✕' },
  unavailable: { label: 'Sem dado', icon: '○' },
  info: { label: 'Informação', icon: 'i' }
})

export function statusBadge(status, label = statusMeta[status]?.label) {
  const meta = statusMeta[status] || statusMeta.unavailable
  return `<span class="report-status report-status--${status in statusMeta ? status : 'unavailable'}"><span class="report-status__icon" aria-hidden="true">${meta.icon}</span>${escapeHtml(label || meta.label)}</span>`
}

export function figure({ id = '', title, body, howToRead, source, premise, className = '' }) {
  const notes = [['Como ler', howToRead], ['Fonte', source], ['Premissa', premise]].filter(([, value]) => value)
  return `<figure class="report-figure ${className}"${id ? ` id="${escapeHtml(id)}"` : ''}><figcaption class="report-figure__title">${title}</figcaption>${body}${notes.length ? `<dl class="report-figure__notes">${notes.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join('')}</dl>` : ''}</figure>`
}

export function emptyState(message, { title = '' } = {}) {
  return `<div class="report-empty" role="note">${title ? `<p class="report-empty__title">${title}</p>` : ''}<p>${message}</p></div>`
}

function tableWrap(label, table) {
  return `<div class="report-table-scroll" role="region" tabindex="0" aria-label="${escapeHtml(label)}">${table}</div>`
}

function chartKey(items) {
  return `<div class="report-key">${items.map(([mark, text]) => `<span><span class="report-swatch report-swatch--${mark}" aria-hidden="true"></span>${escapeHtml(text)}</span>`).join('')}</div>`
}

// ── Category colours ─────────────────────────────────────────────────────
// Fixed order per dimension; slots follow the order of the present segments,
// so neighbours in a stack are always neighbours in the validated palette.
// Beyond five, the tail folds into "Outros" (neutral grey) with its names.
export function categorySegments(segments, { otherKeys = ['other', 'unknown'], otherLabel = 'Outros' } = {}) {
  const rows = segments.filter(row => finite(row.amount) && row.amount > 0.005)
  const regular = rows.filter(row => !otherKeys.includes(row.key))
  const kept = regular.slice(0, categorySlots)
  const folded = [...regular.slice(categorySlots), ...rows.filter(row => otherKeys.includes(row.key))]
  const result = kept.map((row, index) => ({ ...row, slot: index + 1 }))
  if (folded.length) {
    const amount = folded.reduce((total, row) => total + row.amount, 0)
    const share = folded.reduce((total, row) => total + (row.share || 0), 0)
    const label = folded.length === 1 && otherKeys.includes(folded[0].key) ? folded[0].label : `${otherLabel}: ${folded.map(row => row.label).join(', ')}`
    result.push({ key: 'other', label, amount, share, slot: 'other', folded: folded.length })
  }
  return result
}

// Part-to-whole bar of 28px with the share printed inside when it fits, and a
// legend in block order with name, amount and share.
export function segmentedBar({ segments, currency, label }) {
  const rows = categorySegments(segments)
  if (!rows.length) return emptyState('Sem valores para esta dimensão.')
  const bar = rows.map(row => `<span class="report-segment report-cat--${row.slot}" style="flex-grow:${round(Math.max(row.share, 0.0001) * 1000)}">${row.share >= 0.09 ? `<span class="report-segment__label">${escapeHtml(formatReportPercent(row.share))}</span>` : ''}</span>`).join('')
  const legend = rows.map(row => `<li><span class="report-swatch report-cat--${row.slot}" aria-hidden="true"></span><span class="report-legend__name">${escapeHtml(row.label)}</span><span class="report-legend__value">${escapeHtml(formatReportMoney(row.amount, currency))} · ${escapeHtml(formatReportPercent(row.share))}</span></li>`).join('')
  return `<div class="report-stack"><div class="report-stack__bar" aria-hidden="true">${bar}</div><ul class="report-legend" aria-label="${escapeHtml(label)}">${legend}</ul></div>`
}

// ── Row charts: one answer per row ───────────────────────────────────────
// Name (with the amounts behind it), bar, signed value right next to the bar
// and the situation in words with an icon. The scale is written on the bars'
// own header, not in a legend. The visual layer is aria-hidden; the same
// numbers go to a screen-reader table. Desktop: one line per row. Small
// screens: name and situation, then bar and value; the bar keeps the same
// width in every row, so the reference marks line up.
function rowChart({ className = '', caption, head, rows, srHead, srRows }) {
  const header = head ? `<div class="report-rowchart__row report-rowchart__head"><span class="report-rowchart__name">${head.name || ''}</span><span class="report-rowchart__track">${head.track || ''}</span><span class="report-rowchart__value">${head.value || ''}</span><span class="report-rowchart__status">${head.status || ''}</span></div>` : ''
  const visual = `<div class="report-rowchart ${className}" aria-hidden="true">${header}<ol class="report-rowchart__list">${rows.join('')}</ol></div>`
  // Block wrapper: a <table> grows to its content and ignores the 1px box.
  const table = `<div class="sr-only"><table><caption>${escapeHtml(caption)}</caption><thead><tr>${srHead.map(cell => `<th scope="col">${cell}</th>`).join('')}</tr></thead><tbody>${srRows.map(row => `<tr>${row.map((cell, index) => index ? `<td>${cell}</td>` : `<th scope="row">${cell}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`
  return visual + table
}

// `after`: a full-width line under the row (the reading sentence of the Pulso).
function chartRow({ tone, name, detail = '', track, value, note = '', status = '', className = '', after = '' }) {
  return `<li class="report-rowchart__row report-rowchart__row--${tone}${className ? ` ${className}` : ''}"><span class="report-rowchart__name">${name}${detail ? `<span class="report-rowchart__detail">${detail}</span>` : ''}</span><span class="report-rowchart__track">${track}</span><span class="report-rowchart__value report-num--${tone}">${value}${note ? `<span class="report-rowchart__note">${note}</span>` : ''}</span><span class="report-rowchart__status">${status}</span>${after ? `<span class="report-rowchart__after">${after}</span>` : ''}</li>`
}

// Text effect with arrow and sign words, for rows that are not a state badge.
function effectText(tone, text) {
  const arrow = tone === 'favorable' ? '↑' : tone === 'unfavorable' ? '↓' : '='
  return `<span class="report-effect report-num--${tone}"><span aria-hidden="true">${arrow}</span> ${escapeHtml(text)}</span>`
}

// ── Diverging bars: deviation from plan to date ─────────────────────────
// Question: which categories spent more (or less) than planned so far?
// Red only for material excess; non-material excess is neutral; below plan is
// favourable. Rows on plan (rounded zero) leave the chart and are named in one
// sentence. Zero sits in the middle when some row is below plan, else at the
// left edge, so a chart with only excesses uses the whole width.
const divergingStatus = {
  unfavorable: ['risk', 'Bem acima do plano'],
  muted: ['info', 'Pouco acima do plano'],
  favorable: ['ok', 'Abaixo do plano']
}
export function divergingRows({ rows, currency, caption }) {
  if (!rows.length) return emptyState('Sem categorias com gastos registrados no período.')
  const money = (value, options) => escapeHtml(formatReportMoney(value, currency, options))
  const onPlan = rows.filter(row => Math.round(row.delta) === 0)
  const moved = rows.filter(row => Math.round(row.delta) !== 0)
    .map((row, index) => ({ ...row, index }))
    .sort((a, b) => Number(Boolean(b.material)) - Number(Boolean(a.material)) || a.index - b.index)
  const onPlanNote = onPlan.length ? `<p class="report-note report-rowchart__aside"><strong>${moved.length ? 'Iguais ao plano' : 'Todas as categorias estão iguais ao plano'}</strong> (${onPlan.length}): ${onPlan.map(row => escapeHtml(row.category)).join(', ')}.</p>` : ''
  if (!moved.length) return onPlanNote
  const centred = moved.some(row => row.delta < 0)
  const zero = centred ? 50 : 0
  const max = Math.max(1, ...moved.map(row => Math.abs(row.delta)))
  const room = centred ? 50 : 100
  const toneOf = row => row.delta < 0 ? 'favorable' : row.material ? 'unfavorable' : 'muted'
  const percentOf = row => finite(row.deltaPercent) ? formatReportPercent(row.deltaPercent, { signed: true }) : ''
  const visual = moved.map(row => {
    const tone = toneOf(row)
    const width = Math.abs(row.delta) / max * room
    const bar = `<span class="report-rowchart__axis" style="left:${pct(zero)}"></span><span class="report-bar report-bar--${tone}" style="left:${pct(row.delta > 0 ? zero : zero - width)};width:${pct(Math.max(width, 0.8))}"></span>`
    const [status, label] = divergingStatus[tone]
    return chartRow({ tone, name: escapeHtml(row.category), detail: `${money(row.actual)} de ${money(row.plannedToDate)} previstos`, track: bar, value: money(row.delta, { signed: true }), note: escapeHtml(percentOf(row)), status: statusBadge(status, label) })
  })
  const axis = centred
    ? `<span class="report-rowchart__axis" style="left:50%"></span><span class="report-rowchart__halves"><span>◀ gastou menos</span><span>gastou mais ▶</span></span>`
    : `<span class="report-rowchart__axis" style="left:0%"></span><span class="report-rowchart__halves report-rowchart__halves--right"><span>0 = igual ao plano · gastou mais ▶</span></span>`
  const table = rowChart({
    className: 'report-rowchart--diverging',
    caption,
    head: { track: axis, value: 'Diferença', status: 'Situação' },
    rows: visual,
    srHead: ['Categoria', 'Planejado até o mês', 'Realizado', 'Diferença', 'Situação'],
    srRows: moved.map(row => [escapeHtml(row.category), money(row.plannedToDate), money(row.actual), `${money(row.delta, { signed: true })}${percentOf(row) ? ` (${escapeHtml(percentOf(row))})` : ''}`, escapeHtml(divergingStatus[toneOf(row)][1])])
  })
  return table + onPlanNote
}

// ── Índice Pulso: five scores on one 0–20 scale ─────────────────────────
// Question: which component holds the total back? Every row has the same
// scale, so the bars compare directly; the bar is the points, never money.
// A component without data keeps a dashed empty track and "—": it is neither
// 0 nor 20. Bars are brand-coloured; below the weak mark (spec: 40% of 20)
// they turn amber, and the word is always written next to them. Rows arrive
// with their texts already formatted (HTML-safe) by the view.
export const pulseRowMax = 20
export function pulseRows({ rows, caption }) {
  if (!rows.length) return emptyState('Sem indicadores do Pulso para mostrar.')
  const visual = rows.map(row => {
    // Not applicable (P in retirement): no track at all, so it never reads as zero.
    const track = row.available
      ? `<span class="report-pulse-track"></span><span class="report-bar report-bar--${row.weak ? 'warning' : 'brand'}" style="width:${pct(clamp(row.points, 0, pulseRowMax) / pulseRowMax * 100)}"></span>`
      : row.notApplicable ? '' : '<span class="report-pulse-track report-pulse-track--empty"></span>'
    return chartRow({
      tone: 'neutral',
      className: `report-rowchart__row--pulse${row.available ? '' : row.notApplicable ? ' report-rowchart__row--not-applicable' : ' report-rowchart__row--unavailable'}`,
      name: `<span class="report-pulse-letter">${escapeHtml(row.letter)}</span><span class="report-pulse-name">${escapeHtml(row.label)}</span>`,
      detail: row.detail,
      track,
      value: row.available ? row.pointsText : '—',
      note: row.available ? `de ${pulseRowMax}` : row.notApplicable ? 'não se aplica' : 'sem dados',
      status: (row.badges || []).map(badge => statusBadge(...badge)).join(''),
      after: row.sentence
    })
  })
  const scale = '<span class="report-rowchart__scale"><span>0</span><span>10</span><span>20 pontos</span></span>'
  return rowChart({
    className: 'report-rowchart--pulse',
    caption,
    head: { track: scale, value: 'Pontos', status: 'Destaque' },
    rows: visual,
    srHead: ['Indicador', 'Valor medido', 'Referência', 'Pontos, de 0 a 20', 'Destaque', 'Leitura'],
    srRows: rows.map(row => [escapeHtml(row.label), row.valueText, row.referenceText, row.available ? `${row.pointsText} de ${pulseRowMax}` : row.notApplicable ? 'Não se aplica' : 'Sem dados', (row.badges || []).length ? row.badges.map(badge => escapeHtml(badge[1])).join(', ') : '—', row.sentence])
  })
}

// ── Annual quota: how much of each yearly budget is gone ────────────────
// Question: will a category run out of its yearly budget? The track is the
// whole quota (0 to 100%), so the scale never changes. The bar stops at 100%;
// what passed the quota is written next to it. The vertical line is the
// expected pace (months elapsed / 12), labelled once on the header.
const quotaStatus = { exceeded: ['risk', 'Estourou a cota', 'unfavorable'], ahead: ['attention', 'Acima do ritmo', 'warning'], 'on-track': ['ok', 'Dentro do ritmo', 'brand'] }
export function quotaRows({ rows, currency, caption, paceLabel = 'hoje' }) {
  if (!rows.length) return emptyState('Sem cotas anuais com gastos registrados.')
  const money = value => escapeHtml(formatReportMoney(value, currency))
  const elapsed = clamp(rows[0].elapsedShare, 0, 1)
  const leftOver = row => finite(row.remaining) ? row.remaining : row.annualPlanned - row.actual
  const balanceText = row => {
    const rest = leftOver(row)
    return Math.round(rest) < 0 ? `passou ${money(-rest)}` : Math.round(rest) === 0 ? 'cota toda usada' : `sobram ${money(rest)}`
  }
  const visual = rows.map(row => {
    const [status, label, bar] = quotaStatus[row.status] || quotaStatus['on-track']
    const tone = status === 'risk' ? 'unfavorable' : 'neutral'
    const track = `<span class="report-rowchart__quota"></span><span class="report-bar report-bar--${bar}" style="width:${pct(Math.min(row.usedShare, 1) * 100)}"></span><span class="report-rowchart__pace" style="left:${pct(elapsed * 100)}"></span>`
    return chartRow({ tone, className: row.usedShare > 1 ? 'report-rowchart__row--over' : '', name: escapeHtml(row.category), detail: `${money(row.actual)} de ${money(row.annualPlanned)} · ${balanceText(row)}`, track, value: escapeHtml(formatReportPercent(row.usedShare)), status: statusBadge(status, label) })
  })
  const paceTag = `ritmo esperado ${escapeHtml(paceLabel)}: ${escapeHtml(formatReportPercent(elapsed))}`
  const after = elapsed <= 0.5
  const axis = `<span class="report-rowchart__scale"><span>0%</span><span>100% = cota do ano</span></span><span class="report-rowchart__pace-tag report-rowchart__pace-tag--${after ? 'after' : 'before'}" style="${after ? `margin-left:${pct(elapsed * 100)}` : `margin-right:${pct(100 - elapsed * 100)}`}">${after ? `▼\u00a0${paceTag}` : `${paceTag}\u00a0▼`}</span>`
  const table = rowChart({
    className: 'report-rowchart--quota',
    caption,
    head: { track: axis, value: 'Usado da cota', status: 'Situação' },
    rows: visual,
    srHead: ['Categoria', 'Usado da cota anual', 'Gasto e cota do ano', 'Sobra ou excesso', 'Situação'],
    srRows: rows.map(row => [escapeHtml(row.category), escapeHtml(formatReportPercent(row.usedShare)), `${money(row.actual)} de ${money(row.annualPlanned)}`, balanceText(row), escapeHtml((quotaStatus[row.status] || quotaStatus['on-track'])[1])])
  })
  return table
}

// ── Bridge as diverging bars ─────────────────────────────────────────────
// Question: what explains the gap between the first total and the last one
// (planned → actual balance, wealth at the start → end of the year)? A
// waterfall drawn from zero spends the width on the two big totals and leaves
// the deviations as small floating pieces. Here the totals go to the figure
// title; each step is a bar from zero on the same scale (right: added, left:
// took away) and the last row is their sum, the net change. The running
// balance after each step stays in the screen-reader table.
export function bridgeRows({ steps, currency, caption, totalKinds = ['total', 'start', 'end'], subject = 'o saldo', afterLabel = 'Saldo depois', netLabel = 'Diferença total', netDetail = '' }) {
  if (!steps.length) return emptyState('Sem valores para a ponte.')
  const money = (value, options) => escapeHtml(formatReportMoney(value, currency, options))
  const isTotal = step => totalKinds.includes(step.kind)
  let running = 0
  const placed = steps.map(step => {
    if (isTotal(step)) { running = step.value; return { ...step, to: step.value } }
    running += step.value
    return { ...step, to: running }
  })
  const totals = placed.filter(isTotal)
  const deltas = placed.filter(step => !isTotal(step))
  const toneOf = value => Math.round(value) === 0 ? 'neutral' : value > 0 ? 'favorable' : 'unfavorable'
  const shortEffect = { favorable: 'aumentou', unfavorable: 'reduziu', neutral: 'sem efeito' }
  const effectOf = tone => tone === 'favorable' ? `aumentou ${subject}` : tone === 'unfavorable' ? `reduziu ${subject}` : 'sem efeito'
  const net = totals.length >= 2 ? totals.at(-1).value - totals[0].value : deltas.reduce((sum, step) => sum + step.value, 0)
  const values = [...deltas.map(step => step.value), net].filter(value => Math.round(value) !== 0)
  const hasUp = values.some(value => value > 0), hasDown = values.some(value => value < 0)
  const zero = hasUp && hasDown ? 50 : hasDown ? 100 : 0
  const room = hasUp && hasDown ? 50 : 100
  const max = Math.max(1, ...values.map(Math.abs))
  const track = value => {
    const axis = `<span class="report-rowchart__axis" style="left:${pct(zero)}"></span>`
    if (Math.round(value) === 0) return `${axis}<span class="report-rowchart__mark" style="left:${pct(zero)}"></span>`
    const width = Math.max(Math.abs(value) / max * room, 0.8)
    return `${axis}<span class="report-bar report-bar--${toneOf(value)}" style="left:${pct(value > 0 ? zero : zero - width)};width:${pct(width)}"></span>`
  }
  const rows = deltas.map(step => {
    const tone = toneOf(step.value)
    return chartRow({ tone, name: escapeHtml(step.label), track: track(step.value), value: money(step.value, { signed: true }), status: effectText(tone, shortEffect[tone]) })
  })
  const netTone = toneOf(net)
  const netBar = Math.round(net) === 0 ? track(0) : track(net).replace(`report-bar--${netTone}`, `report-bar--total`)
  rows.push(chartRow({ tone: netTone, className: 'report-rowchart__row--total report-rowchart__row--net', name: escapeHtml(netLabel), detail: escapeHtml(netDetail), track: netBar, value: money(net, { signed: true }), status: effectText(netTone, shortEffect[netTone]) }))
  // Short on purpose: the subject is in the column title and in each row.
  const reduced = '◀ reduziu', added = 'aumentou ▶'
  const axis = hasUp && hasDown
    ? `<span class="report-rowchart__axis" style="left:50%"></span><span class="report-rowchart__halves"><span>${escapeHtml(reduced)}</span><span>${escapeHtml(added)}</span></span>`
    : hasDown
      ? `<span class="report-rowchart__axis" style="left:100%"></span><span class="report-rowchart__halves report-rowchart__halves--left"><span>${escapeHtml(reduced)} · 0</span></span>`
      : `<span class="report-rowchart__axis" style="left:0%"></span><span class="report-rowchart__halves report-rowchart__halves--right"><span>0 · ${escapeHtml(added)}</span></span>`
  return rowChart({
    className: 'report-rowchart--bridge',
    caption,
    head: { track: axis, value: 'Valor', status: escapeHtml(`Efeito n${subject}`) },
    rows,
    srHead: ['Etapa', 'Valor', 'Efeito', afterLabel],
    srRows: [
      ...placed.map(step => [escapeHtml(step.label), isTotal(step) ? money(step.value) : money(step.value, { signed: true }), isTotal(step) ? 'Total' : escapeHtml(effectOf(toneOf(step.value))), money(step.to)]),
      [escapeHtml(netLabel), money(net, { signed: true }), escapeHtml(effectOf(netTone)), '—']
    ]
  })
}

// ── Current × target with the tolerance band ─────────────────────────────
const allocationStatus = { within: ['ok', 'Dentro da banda'], below: ['attention', 'Abaixo do alvo'], above: ['attention', 'Acima do alvo'] }
export function allocationRows({ rows, currency, caption }) {
  if (!rows.length) return emptyState('Sem alvo para esta dimensão.')
  const scale = clamp(Math.ceil(Math.max(0.2, ...rows.flatMap(row => [row.currentShare, row.high])) * 10) / 10, 0.2, 1)
  const at = value => pct(value / scale * 100)
  const body = rows.map(row => {
    const [status, label] = allocationStatus[row.status] || allocationStatus.within
    return `<tr><th scope="row">${escapeHtml(row.label)}</th><td class="report-chart-cell" aria-hidden="true"><span class="report-dot-band"><span class="report-dot-band__band" style="left:${at(row.low)};width:${pct((row.high - row.low) / scale * 100)}"></span><span class="report-dot-band__target" style="left:${at(row.targetShare)}"></span><span class="report-dot-band__dot report-dot-band__dot--${row.status === 'within' ? 'within' : 'outside'}" style="left:${at(row.currentShare)}"></span></span></td><td>${escapeHtml(formatReportPercent(row.currentShare))}</td><td>${escapeHtml(formatReportPercent(row.targetShare))}</td><td>${escapeHtml(formatReportPoints(row.deviation, { signed: true }))}</td><td>${statusBadge(status, label)}</td><td>${escapeHtml(formatReportMoney(row.amountToTarget, currency, { signed: true }))}</td></tr>`
  }).join('')
  return chartKey([['dot', 'Ponto: parcela atual'], ['target', 'Traço: alvo'], ['band-inner', 'Faixa: tolerância']]) + tableWrap(caption, `<table class="report-table report-table--chart"><caption class="sr-only">${escapeHtml(caption)}</caption><thead><tr><th scope="col">Item</th><th scope="col" class="report-chart-cell"><span class="report-axis-label"><span>0%</span><span>${escapeHtml(formatReportPercent(scale))}</span></span></th><th scope="col">Atual</th><th scope="col">Alvo</th><th scope="col">Desvio</th><th scope="col">Situação</th><th scope="col">Para chegar ao alvo</th></tr></thead><tbody>${body}</tbody></table>`)
}

// ── Reserve months against the target, with risk and attention zones ───
export function reserveBullet({ months, targetMonths, riskMonths }) {
  if (![months, targetMonths, riskMonths].every(finite) || months < 0 || targetMonths <= 0 || riskMonths < 0 || riskMonths > targetMonths) return emptyState('Sem base válida para calcular os meses de reserva.')
  const scale = Math.ceil(Math.max(targetMonths * 1.5, months + 1))
  const capped = Math.min(months, scale)
  const at = value => pct(value / scale * 100)
  const status = months >= targetMonths ? 'brand' : months >= riskMonths ? 'warning' : 'unfavorable'
  const tickValues = [0]
  for (const value of [...new Set([riskMonths, targetMonths])]) {
    if ((value - tickValues.at(-1)) / scale >= 0.1 && (scale - value) / scale >= 0.1) tickValues.push(value)
  }
  tickValues.push(scale)
  const ticks = tickValues.map(value => `<span style="left:${at(value)}">${escapeHtml(String(value))}</span>`).join('')
  return chartKey([['brand', 'Barra: reserva atual'], ['tick', `Traço: meta de ${targetMonths} meses`]]) + `<p class="report-note">Escala em meses de despesas.</p><div class="report-reserve" aria-hidden="true"><div class="report-reserve__track"><span class="report-reserve__zone report-reserve__zone--risk" style="width:${at(riskMonths)}"></span><span class="report-reserve__zone report-reserve__zone--attention" style="left:${at(riskMonths)};width:${pct((targetMonths - riskMonths) / scale * 100)}"></span><span class="report-bar report-bar--${status}" style="width:${at(capped)}"></span><span class="report-bullet__tick report-bullet__tick--target" style="left:${at(targetMonths)}"></span></div><div class="report-reserve__scale">${ticks}</div></div>`
}

// Paired bars per currency: share of assets and share of expenses.
export function currencyPairs({ rows, caption }) {
  if (!rows.length) return emptyState('Sem moedas para comparar.')
  const body = rows.map(row => `<tr><th scope="row">${escapeHtml(row.currency)}</th><td class="report-chart-cell" aria-hidden="true"><span class="report-pair"><span class="report-bar report-bar--brand" style="width:${pct(row.assetShare * 100)}"></span><span class="report-bar report-bar--slate" style="width:${pct(row.expenseShare * 100)}"></span></span></td><td>${escapeHtml(formatReportPercent(row.assetShare))}</td><td>${escapeHtml(formatReportPercent(row.expenseShare))}</td><td>${escapeHtml(formatReportPoints(row.gap, { signed: true }))}</td></tr>`).join('')
  return chartKey([['brand', 'Parcela dos ativos'], ['slate', 'Parcela das despesas']]) + tableWrap(caption, `<table class="report-table report-table--chart"><caption class="sr-only">${escapeHtml(caption)}</caption><thead><tr><th scope="col">Moeda</th><th scope="col" class="report-chart-cell"><span class="report-axis-label"><span>0%</span><span>100%</span></span></th><th scope="col">Ativos</th><th scope="col">Despesas</th><th scope="col">Diferença</th></tr></thead><tbody>${body}</tbody></table>`)
}

// ── SVG line charts ──────────────────────────────────────────────────────
function niceTicks(low, high, count = 4) {
  if (!(high > low)) { high = low + 1 }
  const raw = (high - low) / count
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].find(value => value * magnitude >= raw) * magnitude
  const start = Math.floor(low / step) * step, end = Math.ceil(high / step) * step
  return Array.from({ length: Math.round((end - start) / step) + 1 }, (_, index) => round(start + index * step))
}

// Keeps end labels at least `gap` apart without leaving the plot.
function spread(labels, gap, top, bottom) {
  const sorted = [...labels].sort((a, b) => a.y - b.y)
  for (let index = 1; index < sorted.length; index++) sorted[index].y = Math.max(sorted[index].y, sorted[index - 1].y + gap)
  const overflow = sorted.length ? sorted.at(-1).y - bottom : 0
  if (overflow > 0) for (const label of sorted) label.y -= overflow
  for (let index = sorted.length - 2; index >= 0; index--) sorted[index].y = Math.min(sorted[index].y, sorted[index + 1].y - gap)
  for (const label of sorted) label.y = Math.max(label.y, top)
  return labels
}

const lineFrame = { width: 680, height: 224, left: 84, right: 500, top: 30, bottom: 190 }
const axisMoney = (value, currency) => isMoneyMasked() ? maskedMoney(currency) : (value < 0 ? minusSign : '') + formatCompactCurrency(Math.abs(value), currency)

function chartFrame(svg, { label, currency, basis = '', values = [], key = '' }) {
  return `<p class="report-chart-unit">${escapeHtml([`Valores em ${currency}`, basis].filter(Boolean).join(' · '))}</p>${key}<div class="report-chart-scroll" role="region" tabindex="0" aria-label="${escapeHtml(label)}. Gráfico com rolagem horizontal">${svg}</div><p class="report-chart-hint report-screen-only">Deslize o gráfico na horizontal para ler as datas e a escala.</p>${values.length ? `<ul class="report-chart-values">${values.map(([name, value]) => `<li><span>${escapeHtml(name)}</span><strong>${escapeHtml(formatReportMoney(value, currency))}</strong></li>`).join('')}</ul>` : ''}`
}

const monthPosition = month => {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(month))
  return match ? Number(match[1]) * 12 + Number(match[2]) - 1 : NaN
}
const datePosition = date => /^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? Date.parse(`${date}T00:00:00Z`) / 86400000 : NaN
const straightLine = points => points.map(([x, y], index) => `${index ? 'L' : 'M'}${round(x)},${round(y)}`).join(' ')

function timeAxis(positions, frame) {
  const start = positions[0], end = positions.at(-1)
  return index => frame.left + (end === start ? 0.5 : (positions[index] - start) / (end - start)) * (frame.right - frame.left)
}

// Select ticks by visual distance, so close observations do not overlap.
function timeLabels(series, x, text, minimumGap = 72) {
  const last = series.length - 1
  const labels = []
  series.forEach((row, index) => {
    if (index === last || ((!labels.length || x(index) - labels.at(-1).x >= minimumGap) && x(last) - x(index) >= minimumGap)) labels.push({ x: x(index), text: text(row) })
  })
  return labels
}

function endLabels(items, frame, y, endX = frame.right) {
  const labels = spread(items.map(item => ({ ...item, y: y(item.value) + 4 })), 20, frame.top + 4, frame.bottom + 4)
  return labels.map(item => `<path class="report-svg-leader" d="M${round(endX)},${round(y(item.value))} L${frame.right + 10},${round(item.y - 4)}"/><text class="report-svg-label${item.strong ? ' report-svg-label--strong' : ''}" x="${frame.right + 16}" y="${round(item.y)}">${escapeHtml(item.name)}</text>`).join('')
}

function lineAxes({ ticks, y, xLabels, frame }) {
  const grid = ticks.map(tick => `<line class="report-svg-grid${tick.value === 0 ? ' report-svg-grid--zero' : ''}" x1="${frame.left}" x2="${frame.right}" y1="${round(y(tick.value))}" y2="${round(y(tick.value))}"/><text class="report-svg-tick" x="${frame.left - 8}" y="${round(y(tick.value) + 4)}" text-anchor="end">${escapeHtml(tick.text)}</text>`)
  return grid.join('') + xLabels.map(label => `<text class="report-svg-tick" x="${round(label.x)}" y="${frame.bottom + 20}" text-anchor="middle">${escapeHtml(label.text)}</text>`).join('')
}

// Monthly net-worth line. The date scale preserves missing months.
// Baseline need not be zero. First and last values also appear in HTML.
export function historyLine({ series, currency, label }) {
  series = series.filter(row => finite(row.netWorth) && finite(monthPosition(row.month))).sort((a, b) => monthPosition(a.month) - monthPosition(b.month))
  if (!series.length) return emptyState('Sem fotos mensais válidas do patrimônio.')
  const frame = lineFrame
  const values = series.map(row => row.netWorth)
  const low = Math.min(...values), high = Math.max(...values)
  const pad = (high - low) * 0.15 || Math.abs(high) * 0.05 || 1
  const tickValues = niceTicks(low - pad, high + pad)
  const min = tickValues[0], max = tickValues.at(-1)
  const x = timeAxis(series.map(row => monthPosition(row.month)), frame)
  const y = value => frame.bottom - (value - min) / (max - min) * (frame.bottom - frame.top)
  const ticks = tickValues.map(value => ({ value, text: axisMoney(value, currency) }))
  const points = series.map((row, index) => [x(index), y(row.netWorth)])
  const xLabels = timeLabels(series, x, row => shortMonth(row.month))
  const last = series.at(-1)
  const svg = `<svg class="report-svg" viewBox="0 0 ${frame.width} ${frame.height}" role="img" aria-label="${escapeHtml(label)}">${lineAxes({ ticks, y, xLabels, frame })}<path class="report-svg-line" d="${straightLine(points)}"/>${points.map(([px, py]) => `<circle class="report-svg-dot" cx="${round(px)}" cy="${round(py)}" r="4"/>`).join('')}${endLabels([{ name: 'Patrimônio líquido', value: last.netWorth, strong: true }], frame, y, points.at(-1)[0])}</svg>`
  return chartFrame(svg, { label, currency, basis: 'Saldos registrados, sem ajuste pela inflação', values: [[shortMonth(series[0].month), series[0].netWorth], [shortMonth(last.month), last.netWorth]] })
}

// Balance x amount invested of the whole portfolio. Same scale for both lines.
// The x axis follows elapsed calendar days, including gaps between records.
export function balanceInvestedLine({ series, currency, label }) {
  series = series.filter(row => finite(row.balance) && finite(row.invested) && finite(datePosition(row.date))).sort((a, b) => datePosition(a.date) - datePosition(b.date))
  if (!series.length) return emptyState('Sem saldos válidos com data para comparar.')
  const frame = lineFrame
  const values = series.flatMap(row => [row.balance, row.invested])
  const low = Math.min(0, ...values), high = Math.max(...values)
  const tickValues = niceTicks(low, high + (high - low) * 0.08)
  const min = tickValues[0], max = tickValues.at(-1)
  const x = timeAxis(series.map(row => datePosition(row.date)), frame)
  const y = value => frame.bottom - (value - min) / (max - min) * (frame.bottom - frame.top)
  const ticks = tickValues.map(value => ({ value, text: axisMoney(value, currency) }))
  const xLabels = timeLabels(series, x, row => `${row.date.slice(8, 10)}/${row.date.slice(5, 7)}/${row.date.slice(2, 4)}`, 84)
  const balance = series.map((row, index) => [x(index), y(row.balance)])
  const invested = series.map((row, index) => `${index ? `H${round(x(index))} V` : 'M'}${index ? '' : `${round(x(index))} `}${round(y(row.invested))}`).join(' ')
  const last = series.at(-1)
  const svg = `<svg class="report-svg" viewBox="0 0 ${frame.width} ${frame.height}" role="img" aria-label="${escapeHtml(label)}">${lineAxes({ ticks, y, xLabels, frame })}<path class="report-svg-line report-svg-line--muted" d="${invested}" fill="none"/><path class="report-svg-line" d="${straightLine(balance)}"/>${balance.map(([px, py]) => `<circle class="report-svg-dot" cx="${round(px)}" cy="${round(py)}" r="4"/>`).join('')}${endLabels([{ name: 'Saldo', value: last.balance, strong: true }, { name: 'Aportado', value: last.invested }], frame, y, balance.at(-1)[0])}</svg>`
  return chartFrame(svg, { label, currency, basis: 'Datas dos saldos informados', key: chartKey([['line', 'Linha contínua: saldo'], ['dashed', 'Degraus tracejados: aportado']]), values: [['Saldo final', last.balance], ['Aportado até a data', last.invested]] })
}

export function shortMonth(month) {
  const names = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
  const match = /^(\d{4})-(\d{2})$/.exec(String(month || ''))
  return match ? `${names[Number(match[2]) - 1]}/${match[1].slice(2)}` : String(month || '')
}

// Median with P10–P90 and P25–P75 bands, retirement marker, real values.
export function fanChart({ series, currency, retirementYear, label, bands = true }) {
  series = series.filter(row => finite(Number(row.year)) && ['p10', 'p25', 'p50', 'p75', 'p90'].every(key => finite(row[key]))).map(row => ({ ...row, year: Number(row.year) })).sort((a, b) => a.year - b.year)
  if (!series.length) return emptyState('Sem cenários válidos para a projeção.')
  const frame = lineFrame
  const values = series.flatMap(row => [row.p10, row.p90]).filter(finite)
  const tickValues = niceTicks(Math.min(0, ...values), Math.max(...values), 5)
  const min = tickValues[0], max = tickValues.at(-1)
  const x = timeAxis(series.map(row => row.year), frame)
  const y = value => frame.bottom - (value - min) / (max - min) * (frame.bottom - frame.top)
  const ticks = tickValues.map(value => ({ value, text: axisMoney(value, currency) }))
  const band = (low, high) => {
    const upper = series.map((row, index) => [x(index), y(row[high])])
    const lower = series.map((row, index) => [x(index), y(row[low])]).reverse()
    return `${planningChartLine(upper)} ${planningChartLine(lower).replace(/^M/, 'L')} Z`
  }
  const xLabels = timeLabels(series, x, row => String(row.year))
  const retirementIndex = series.findIndex(row => row.year === retirementYear)
  const marker = retirementIndex >= 0 ? `<line class="report-svg-marker" x1="${round(x(retirementIndex))}" x2="${round(x(retirementIndex))}" y1="${frame.top}" y2="${frame.bottom}"/><text class="report-svg-tick report-svg-tick--strong" x="${round(x(retirementIndex))}" y="${frame.top - 10}" text-anchor="${x(retirementIndex) > (frame.left + frame.right) / 2 ? 'end' : 'start'}">Aposentadoria ${escapeHtml(String(retirementYear))}</text>` : ''
  const last = series.at(-1)
  const ends = (bands ? [['p90', 'Superior (P90)'], ['p50', 'Mediana (P50)'], ['p10', 'Inferior (P10)']] : [['p50', 'Cenário base']]).map(([key, name]) => ({ value: last[key], name, strong: key === 'p50' }))
  const svg = `<svg class="report-svg" viewBox="0 0 ${frame.width} ${frame.height}" role="img" aria-label="${escapeHtml(label)}">${lineAxes({ ticks, y, xLabels, frame })}${bands ? `<path class="report-svg-band report-svg-band--outer" d="${band('p10', 'p90')}"/><path class="report-svg-band report-svg-band--inner" d="${band('p25', 'p75')}"/>` : ''}<path class="report-svg-line" d="${planningChartLine(series.map((row, index) => [x(index), y(row.p50)]))}"/>${series.length === 1 ? `<circle class="report-svg-dot" cx="${round(x(0))}" cy="${round(y(last.p50))}" r="4"/>` : ''}${marker}${endLabels(ends, frame, y, x(series.length - 1))}</svg>`
  return chartFrame(svg, { label, currency, basis: 'Patrimônio financeiro · poder de compra de hoje', values: ends.map(item => [`${item.name} em ${last.year}`, item.value]) })
}

// Single-series line for the deterministic projection when the bands are not available.
export function projectionLine({ rows, currency, retirementYear, label }) {
  const series = rows.map(row => ({ year: row.year, p10: row.financialAssets, p25: row.financialAssets, p50: row.financialAssets, p75: row.financialAssets, p90: row.financialAssets }))
  return fanChart({ series, currency, retirementYear, label, bands: false })
}

// Twelve-month sparkline on its own min–max range (the values are printed
// next to it); months without records are gaps, not zeros.
export function sparkline(series) {
  const width = 120, height = 28
  const values = series.filter(row => row.recorded).map(row => row.amount)
  const low = Math.min(...values, Infinity), high = Math.max(...values, -Infinity)
  const range = high - low
  const x = index => 2 + index / Math.max(1, series.length - 1) * (width - 4)
  const y = value => range > 0.005 ? height - 4 - (value - low) / range * (height - 8) : height / 2
  const segments = [[]]
  series.forEach((row, index) => { if (row.recorded) segments.at(-1).push([x(index), y(row.amount)]); else if (segments.at(-1).length) segments.push([]) })
  const path = segments.filter(points => points.length).map(points => points.map(([px, py], index) => `${index ? 'L' : 'M'}${round(px)},${round(py)}`).join(' ')).join(' ')
  return `<svg class="report-spark" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`
}
