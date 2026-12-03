import { balanceChartModel } from '../domain/balance-chart.js'
import { calculatedReturn } from '../domain/calculated-return.js'
import { escapeHtml, formatCurrency, formatPercent } from './formatters.js'

// "Histórico do saldo" of one investment: balance x amount invested, and the
// drop from the peak of the flow-adjusted return. Hidden values draw nothing in
// currency. Spec: docs/product/avaliacao-ux-grafico-saldo.md.

// Narrow viewBox: scaled to a phone (about 340 px) the 12.5 unit text stays near 12 px.
const width = 360
// Average width of a character of the 12.5 unit text.
const charWidth = 6.8
// Y labels without the currency, which the caption names: "758 mil", "1,2 mi".
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
const tickText = value => compact.format(value)

// The left gutter fits the longest y label of both charts, so their x axes
// line up and no label leaves the box. The right gutter holds the direct
// labels "Saldo" and "Aportado", outside the plot, clear of crowded points.
function layout(labels) {
  const longest = Math.max(...labels.map(text => text.length))
  return { left: Math.max(36, Math.ceil(longest * charWidth) + 8), right: 70, top: 14, bottom: 26 }
}
const balanceMax = points => Math.max(...points.flatMap(point => [point.amount, point.invested]), 1)
const balanceTicks = points => [0, 0.5, 1].map(share => balanceMax(points) * share)
const dropFloor = model => Math.max(5, Math.ceil(Math.abs(model.maxDrawdown?.value ?? 0) * 100 / 5) * 5) / 100
const date = value => value.split('-').reverse().join('/')
const month = value => `${value.slice(5, 7)}/${value.slice(0, 4)}`
const signed = (value, format) => `${value > 0 ? '▲ +' : value < 0 ? '▼ −' : ''}${format(Math.abs(value))}`
const pct = value => formatPercent(value)

function scales(points, height, top, bottom, pad) {
  const first = Date.parse(points[0].date), last = Date.parse(points.at(-1).date)
  const span = Math.max(last - first, 1)
  return {
    x: value => pad.left + (width - pad.left - pad.right) * (points.length > 1 ? (Date.parse(value) - first) / span : 0.5),
    y: (value, min, max) => top + (height - top - bottom) * (1 - (value - min) / Math.max(max - min, 1e-9))
  }
}

// A "MM/AAAA" label is about 46 units wide: the middle one, centred, needs
// this distance from the first (left aligned) and the last (right aligned).
const labelGap = 70

// First and last dates, and the date nearest the middle of the time axis when
// it fits between them. Points crowded at one end never overlap their labels.
function xLabels(points, x, baseline) {
  const first = points[0], last = points.at(-1)
  const middle = (x(first.date) + x(last.date)) / 2
  const inner = points.slice(1, -1).reduce((best, point) => !best || Math.abs(x(point.date) - middle) < Math.abs(x(best.date) - middle) ? point : best, null)
  const fits = inner && x(inner.date) - x(first.date) >= labelGap && x(last.date) - x(inner.date) >= labelGap
  const picks = points.length === 1 ? [first] : fits ? [first, inner, last] : [first, last]
  return picks.map((point, position) => `<text x="${x(point.date).toFixed(1)}" y="${baseline}" text-anchor="${position === 0 ? 'start' : position === picks.length - 1 ? 'end' : 'middle'}" class="balance-chart__tick">${escapeHtml(month(point.date))}</text>`).join('')
}

// Smaller dots when the median gap between dates is smaller than a dot.
function dotRadius(points, x, normal) {
  const gaps = points.slice(1).map((point, position) => x(point.date) - x(points[position].date)).sort((a, b) => a - b)
  return gaps.length && gaps[Math.floor(gaps.length / 2)] < 14 ? 3 : normal
}

function markerLabel(point, currency, hidden, gainWord = 'rendimento acumulado') {
  const money = value => formatCurrency(value, false, currency)
  // A holding joining the summed portfolio is named apart from applications and redemptions.
  const other = Math.round((point.flow - point.entry) * 100) / 100
  const parts = [point.entry ? `entrada de investimento na carteira, ${money(point.entry)}` : '', other ? `${other > 0 ? 'aplicação' : 'resgate'} de ${money(Math.abs(other))}${point.estimated ? ' (estimado)' : ''}` : '']
  const flow = parts.filter(Boolean).join(', ') || 'sem aplicações ou resgates'
  return hidden ? `${date(point.date)}` : `${date(point.date)}: saldo ${formatCurrency(point.amount, false, currency)}, aportado ${formatCurrency(point.invested, false, currency)}, ${flow}, ${gainWord} ${signed(point.gain, value => formatCurrency(value, false, currency))}`
}

function balanceChart(model, currency, gainWord, pad) {
  const { points } = model
  const height = 200
  const max = balanceMax(points)
  const { x, y } = scales(points, height, pad.top, pad.bottom, pad)
  const yv = value => y(value, 0, max)
  const grid = balanceTicks(points).map(value => `<g><line x1="${pad.left}" x2="${width - pad.right}" y1="${yv(value).toFixed(1)}" y2="${yv(value).toFixed(1)}" class="balance-chart__grid"/><text x="${pad.left - 6}" y="${(yv(value) + 4).toFixed(1)}" text-anchor="end" class="balance-chart__tick">${escapeHtml(tickText(value))}</text></g>`).join('')
  // Entry of a holding in the summed portfolio: a triangle on the x axis.
  const entries = points.filter(point => point.entry).map(point => `<path d="M${(x(point.date) - 5).toFixed(1)} ${yv(0).toFixed(1)} L${x(point.date).toFixed(1)} ${(yv(0) - 8).toFixed(1)} L${(x(point.date) + 5).toFixed(1)} ${yv(0).toFixed(1)} Z" class="balance-chart__entry"/>`).join('')
  const line = points.map((point, position) => `${position ? 'L' : 'M'}${x(point.date).toFixed(1)} ${yv(point.amount).toFixed(1)}`).join(' ')
  // Amount invested moves in steps: it only changes with a flow, never between balances.
  const segments = points.slice(1).map((point, position) => {
    const before = points[position]
    const dash = point.estimated ? ' stroke-dasharray="6 4" class="balance-chart__invested is-estimated"' : ' class="balance-chart__invested"'
    return `<path d="M${x(before.date).toFixed(1)} ${yv(before.invested).toFixed(1)} H${x(point.date).toFixed(1)} V${yv(point.invested).toFixed(1)}"${dash} fill="none"/>`
  }).join('')
  const last = points.at(-1)
  const radius = dotRadius(points, x, 4.5)
  const markers = points.map((point, position) => `<g class="balance-chart__point" data-balance-point="${position}" tabindex="0" role="button" aria-label="${escapeHtml(markerLabel(point, currency, false, gainWord))}" data-readout="${escapeHtml(markerLabel(point, currency, false, gainWord))}">
      <circle cx="${x(point.date).toFixed(1)}" cy="${yv(point.amount).toFixed(1)}" r="22" class="balance-chart__hit"/>
      ${point.estimated ? `<path d="M${x(point.date).toFixed(1)} ${(yv(point.invested) - 5).toFixed(1)} l5 5 l-5 5 l-5 -5 z" class="balance-chart__diamond"/>` : ''}
      <circle cx="${x(point.date).toFixed(1)}" cy="${yv(point.amount).toFixed(1)}" r="${radius}" class="balance-chart__dot"/>
    </g>`).join('')
  // Direct labels in the right gutter, at the last value of each line, one text line apart.
  const apart = 17
  let balanceY = yv(last.amount) + 4, investedY = yv(last.invested) + 4
  if (Math.abs(balanceY - investedY) < apart) {
    const middle = (balanceY + investedY) / 2, above = last.amount >= last.invested
    balanceY = middle + (above ? -apart / 2 : apart / 2); investedY = middle + (above ? apart / 2 : -apart / 2)
  }
  // Both labels inside the plot height, still one line apart at the edges.
  const top = pad.top + 4, bottom = height - pad.bottom
  if (Math.min(balanceY, investedY) < top) { const shift = top - Math.min(balanceY, investedY); balanceY += shift; investedY += shift }
  if (Math.max(balanceY, investedY) > bottom) { const shift = Math.max(balanceY, investedY) - bottom; balanceY -= shift; investedY -= shift }
  const clamp = value => value
  const labelX = width - pad.right + 6
  return `<svg viewBox="0 0 ${width} ${height}" class="balance-chart__svg" aria-hidden="true" focusable="false">${grid}${entries}${segments}<path d="${line}" class="balance-chart__balance" fill="none"/>${markers}
    <text x="${labelX}" y="${clamp(balanceY).toFixed(1)}" text-anchor="start" class="balance-chart__direct">Saldo</text>
    <text x="${labelX}" y="${clamp(investedY).toFixed(1)}" text-anchor="start" class="balance-chart__direct">Aportado</text>${xLabels(points, x, height - 8)}</svg>`
}

function drawdownChart(model, pad) {
  const { points } = model
  const height = 128
  const floor = dropFloor(model)
  const { x, y } = scales(points, height, 10, 22, pad)
  const yv = value => y(value, -floor, 0)
  const radius = dotRadius(points, x, 4)
  const area = `M${x(points[0].date).toFixed(1)} ${yv(0).toFixed(1)} ${points.map(point => `L${x(point.date).toFixed(1)} ${yv(point.drawdown).toFixed(1)}`).join(' ')} L${x(points.at(-1).date).toFixed(1)} ${yv(0).toFixed(1)} Z`
  const line = points.map((point, position) => `${position ? 'L' : 'M'}${x(point.date).toFixed(1)} ${yv(point.drawdown).toFixed(1)}`).join(' ')
  const markers = points.map((point, position) => `<g class="balance-chart__point" data-balance-point="${position}" tabindex="0" role="button" aria-label="${escapeHtml(`${date(point.date)}: queda de ${pct(point.drawdown)} desde o pico`)}" data-readout="${escapeHtml(`${date(point.date)}: retorno acumulado ${pct(point.index - 1)}, pico em ${date(point.peakDate)}, queda ${pct(point.drawdown)}`)}">
      <circle cx="${x(point.date).toFixed(1)}" cy="${yv(point.drawdown).toFixed(1)}" r="22" class="balance-chart__hit"/><circle cx="${x(point.date).toFixed(1)}" cy="${yv(point.drawdown).toFixed(1)}" r="${radius}" class="balance-chart__dot is-drop"/></g>`).join('')
  return `<svg viewBox="0 0 ${width} ${height}" class="balance-chart__svg" aria-hidden="true" focusable="false">
    <line x1="${pad.left}" x2="${width - pad.right}" y1="${yv(0)}" y2="${yv(0)}" class="balance-chart__zero"/><text x="${pad.left - 6}" y="${yv(0) + 4}" text-anchor="end" class="balance-chart__tick">pico</text>
    <text x="${pad.left - 6}" y="${yv(-floor) + 4}" text-anchor="end" class="balance-chart__tick">−${Math.round(floor * 100)}%</text>
    <path d="${area}" class="balance-chart__area"/><path d="${line}" class="balance-chart__drop" fill="none"/>${markers}
    ${points.map((point, position) => position === 0 || position === points.length - 1 ? `<text x="${x(point.date).toFixed(1)}" y="${height - 4}" text-anchor="${position ? 'end' : 'start'}" class="balance-chart__tick">${escapeHtml(month(point.date))}</text>` : '').join('')}</svg>`
}

function dataTable(model, currency, hidden, gainWord) {
  return `<details class="disclosure"><summary>Ver dados</summary><div class="balance-chart__table" role="region" tabindex="0" aria-label="Dados do histórico do saldo"><table><caption class="sr-only">Saldos informados, fluxo e queda desde o pico</caption>
    <thead><tr><th scope="col">Data</th>${hidden ? '' : `<th scope="col">Saldo</th><th scope="col">Fluxo</th><th scope="col">Origem do fluxo</th><th scope="col">Aportado</th><th scope="col">${gainWord.charAt(0).toUpperCase()}${gainWord.slice(1)}</th>`}<th scope="col">Queda desde o pico</th></tr></thead>
    <tbody>${model.points.map(point => `<tr><th scope="row">${escapeHtml(date(point.date))}</th>${hidden ? '' : `<td class="money-value">${escapeHtml(formatCurrency(point.amount, false, currency))}</td><td class="money-value">${point.flow ? escapeHtml(formatCurrency(point.flow, false, currency)) : '—'}</td><td>${point.entry ? 'entrada na carteira' : point.flow ? (point.estimated ? 'estimado' : 'informado') : 'sem fluxo'}</td><td class="money-value">${escapeHtml(formatCurrency(point.invested, false, currency))}</td><td class="money-value">${escapeHtml(signed(point.gain, value => formatCurrency(value, false, currency)))}</td>`}<td>${model.hasDrawdown ? escapeHtml(pct(point.drawdown)) : '—'}</td></tr>`).join('')}</tbody></table></div></details>`
}

// label and open let the whole portfolio reuse the chart with its own title,
// expanded. The portfolio also passes limit (every date), unit ("datas": a
// date sums many balances), toolbar (the period control, shown right under
// the title) and period: the first date when the rows start a period, which
// restarts the amount invested and turns the gain into the gain of the period.
export function renderBalanceHistory(history, { currency = 'BRL', hidden = false, label = 'Histórico do saldo', open = false, limit, unit = 'saldos', toolbar = '', period = null } = {}) {
  const model = balanceChartModel(history, { limit })
  const pad = model.count < 2 ? null : layout([...balanceTicks(model.points).map(tickText), 'pico', `−${Math.round(dropFloor(model) * 100)}%`])
  const gainWord = period ? 'rendimento no período' : 'rendimento acumulado'
  if (model.count < 2) {
    return `<details class="disclosure balance-history" data-balance-history${open ? ' open' : ''}><summary>${escapeHtml(label)}</summary>${toolbar}<p>Informe mais um saldo, com data, para ver a evolução.${model.count === 1 ? ` Hoje há 1 saldo, de ${escapeHtml(date(model.points[0].date))}.` : ''}</p></details>`
  }
  const last = model.points.at(-1)
  const summary = `Em ${month(last.date)}: saldo ${formatCurrency(last.amount, false, currency)}, aportado ${formatCurrency(last.invested, false, currency)}, ${gainWord} ${signed(last.gain, value => formatCurrency(value, false, currency))}${last.gainShare === null ? '' : ` (${signed(last.gainShare, pct)})`}.`
  const status = calculatedReturn(history, { limit }).status
  const dropText = !model.hasDrawdown ? 'A queda desde o pico precisa de 3 saldos.'
    : status === 'implausible' ? 'Variação fora do esperado; provável aporte não registrado.'
    : model.maxDrawdown ? `Maior queda${period ? ' no período' : ''}: ${signed(model.maxDrawdown.value, pct).replace('▼ −', '−')} entre ${date(model.maxDrawdown.from)} e ${date(model.maxDrawdown.to)}. Hoje: ${pct(model.currentDrawdown)} do pico.`
    : 'Sem queda entre os saldos informados.'
  const first = model.points[0].date
  const estimatedNote = model.allEstimated ? '<p class="balance-chart__note">Aportes estimados pelo valor mensal declarado; informe aplicações e resgates para confirmar.</p>' : ''
  const drawdown = model.hasDrawdown && status !== 'implausible'
  const periodNote = period ? `<p class="balance-chart__note">No período, o aportado parte do saldo de ${escapeHtml(date(period))} e soma as aplicações e os resgates seguintes.</p>` : ''
  return `<details class="disclosure balance-history" data-balance-history${open ? ' open' : ''}><summary>${escapeHtml(label)} · ${model.count} ${escapeHtml(unit)}, de ${escapeHtml(month(first))} a ${escapeHtml(month(last.date))}</summary>${toolbar}
    <div class="balance-history__charts">
    <figure class="balance-chart" data-balance-chart>
      <figcaption><strong>Saldo e valor aportado${hidden ? '' : `, em ${escapeHtml(currency)}`}</strong>${hidden ? '' : `<span>${escapeHtml(summary)}</span>`}</figcaption>
      ${hidden ? '<p>Valores ocultos. Gráfico oculto.</p>' : `<div role="img" aria-label="${escapeHtml(summary)}">${balanceChart(model, currency, gainWord, pad)}</div>
      <p class="balance-chart__legend"><span class="is-balance">Saldo informado</span> <span class="is-invested">Aportado (aplicações e resgates)</span> <span class="is-estimated">Tracejado e losango: fluxo estimado, não confirmado</span>${model.points.some(point => point.entry) ? ' <span class="is-entry">Triângulo no eixo: entrada de investimento na carteira</span>' : ''}</p>
      <p class="balance-chart__readout" data-balance-readout aria-live="polite"></p>${periodNote}${estimatedNote}`}
    </figure>
    <figure class="balance-chart" data-balance-chart>
      <figcaption><strong>Queda desde o pico (retorno acumulado)</strong><span>${escapeHtml(dropText)}</span></figcaption>
      ${drawdown ? `<div role="img" aria-label="${escapeHtml(dropText)}">${drawdownChart(model, pad)}</div><p class="balance-chart__readout" data-balance-readout aria-live="polite"></p>` : ''}
      <p class="balance-chart__note">Calculada só entre saldos informados; quedas dentro de um período não aparecem.</p>
    </figure>
    </div>
    ${dataTable(model, currency, hidden, gainWord)}</details>`
}

// One delegated listener set: hover and focus show the same text, arrows move
// between balances and Escape clears it.
export function installBalanceChartInteractions(root = document) {
  const show = (target) => {
    const point = target.closest?.('[data-balance-point]')
    const figure = point?.closest('[data-balance-chart]')
    const out = figure?.querySelector('[data-balance-readout]')
    if (out) out.textContent = point.dataset.readout || ''
  }
  root.addEventListener('focusin', event => show(event.target))
  root.addEventListener('mouseover', event => show(event.target))
  root.addEventListener('keydown', event => {
    const point = event.target.closest?.('[data-balance-point]')
    if (!point) return
    const figure = point.closest('[data-balance-chart]')
    if (event.key === 'Escape') { const out = figure.querySelector('[data-balance-readout]'); if (out) out.textContent = ''; return }
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    const all = [...figure.querySelectorAll('[data-balance-point]')]
    const next = all[all.indexOf(point) + (event.key === 'ArrowRight' ? 1 : -1)]
    if (next) { event.preventDefault(); next.focus() }
  })
}
