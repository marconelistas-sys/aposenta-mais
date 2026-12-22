import { escapeHtml, formatCompactCurrency, privateProjectedCurrency } from './formatters.js'
import { cashFlowDetailIndex, renderCashFlowDetailNavigation } from './cash-flow-detail.js'
import { moneyWithMonthly, moneyWithMonthlyText } from './monthly-equivalent.js'
import { renderFinancialYearChange, renderProjectionMilestones } from './projection-life.js'
import { roundToTotal } from '../domain/projection-composition.js'

const plot = { left: 88, right: 876, top: 42, bottom: 326, width: 900, height: 374 }
const finite = Number.isFinite
const number = value => Number(value.toFixed(2))
const color = value => /^#[\da-f]{3,8}$/i.test(value || '') ? value : '#475569'
const dash = value => /^[\d .]+$/.test(value || '') ? value : ''
const period = row => String(row.year ?? row.month ?? '')

// Monotone interpolation preserves annual observations without inventing peaks.
// Missing observations break the line rather than becoming zero.
export function planningChartLine(points) {
  if (!points.length) return ''
  if (points.length === 1) return `M${number(points[0][0])},${number(points[0][1])}`
  const slopes = points.slice(1).map((point, i) => (point[1] - points[i][1]) / (point[0] - points[i][0]))
  const tangents = points.map((_, i) => i === 0 ? slopes[0] : i === points.length - 1 ? slopes.at(-1) : slopes[i - 1] * slopes[i] <= 0 ? 0 : 2 * slopes[i - 1] * slopes[i] / (slopes[i - 1] + slopes[i]))
  let path = `M${number(points[0][0])},${number(points[0][1])}`
  for (let i = 1; i < points.length; i += 1) {
    const previous = points[i - 1], current = points[i], third = (current[0] - previous[0]) / 3
    path += ` C${number(previous[0] + third)},${number(previous[1] + tangents[i - 1] * third)} ${number(current[0] - third)},${number(current[1] - tangents[i] * third)} ${number(current[0])},${number(current[1])}`
  }
  return path
}

export function planningChart({ title, rows, series, bands = [], currency, hidden, markers = [], details = [], selectedYear, linkedSelection = false, interpolation = 'monotone', annualReadout = false, readoutCaption = '', lifeContext = null, financialBreakdown = false, summary = '' }) {
  if (hidden) return '<p>Valores ocultos. Gráfico oculto.</p>'
  if (!rows.length) return '<p>Nenhum dado neste período.</p>'
  // Stacked series pile positives up and negatives down from zero, in series order.
  const stackSeries = series.filter(item => item.type === 'stack')
  const stackSum = (row, sign) => stackSeries.reduce((sum, item) => sum + (finite(row[item.key]) && Math.sign(row[item.key]) === sign ? row[item.key] : 0), 0)
  const values = rows.flatMap(row => [...series.map(item => item.type === 'stack' ? null : row[item.key]), ...(stackSeries.length ? [stackSum(row, 1), stackSum(row, -1)] : []), ...bands.flatMap(item => [row[item.low], row[item.high]])]).filter(finite)
  // Readout and table use parts rounded to the unit that add up to the rounded total.
  const stackRounded = rows.map(row => { const parts = roundToTotal(stackSeries.map(item => finite(row[item.key]) ? row[item.key] : 0)); return new Map(stackSeries.map((item, index) => [item.key, parts[index]])) })
  const stackValue = (item, index, row) => item.type === 'stack' ? stackRounded[index].get(item.key) : row[item.key]
  if (!values.length) return '<p>Nenhum valor disponível neste período.</p>'
  const hasDetails = details.length === rows.length && details.every(Boolean)
  const initialIndex = cashFlowDetailIndex(hasDetails ? details : rows.map(row => ({ label: period(row) })), selectedYear)
  const detailNavigation = hasDetails ? renderCashFlowDetailNavigation(details, initialIndex) : ''
  const fixedSelection = annualReadout || Boolean(detailNavigation) || linkedSelection && selectedYear != null
  const low = Math.min(0, ...values), high = Math.max(1, ...values)
  const magnitude = 10 ** Math.floor(Math.log10((high - low) / 5))
  const interval = [1, 2, 5, 10].find(value => value * magnitude >= (high - low) / 5) * magnitude
  const min = Math.floor(low / interval) * interval, max = Math.ceil(high / interval) * interval
  // Below zero is a deficit zone, except when only stacked parts (withdrawals, tax) go there.
  const negativeZone = min < 0 && (!stackSeries.length || rows.some(row => series.some(item => item.type !== 'stack' && finite(row[item.key]) && row[item.key] < 0)))
  const x = index => plot.left + (index + 0.5) * (plot.right - plot.left) / rows.length
  const y = value => plot.bottom - (value - min) / (max - min) * (plot.bottom - plot.top)
  const money = value => finite(value) ? privateProjectedCurrency(value, false, currency) : 'Não informado'
  const paths = key => {
    const segments = [[]]
    rows.forEach((row, index) => {
      if (finite(row[key])) segments.at(-1).push([x(index), y(row[key])])
      else if (segments.at(-1).length) segments.push([])
    })
    return segments.map(points => interpolation === 'linear' ? points.map(([px, py], index) => `${index ? 'L' : 'M'}${number(px)},${number(py)}`).join(' ') : planningChartLine(points)).join(' ')
  }
  const grid = Array.from({ length: Math.round((max - min) / interval) + 1 }, (_, index) => {
    const value = min + interval * index
    return `<line x1="${plot.left}" x2="${plot.right}" y1="${y(value)}" y2="${y(value)}" stroke="#e8edf5" stroke-dasharray="3 3"/><text x="${plot.left - 10}" y="${y(value) + 4}" text-anchor="end">${escapeHtml(formatCompactCurrency(value, currency))}</text>`
  }).join('')
  const ticks = rows.map((row, index) => index === 0 || index === rows.length - 1 || index % Math.max(1, Math.ceil(rows.length / 8)) === 0 ? `<text x="${x(index)}" y="${plot.bottom + 25}" text-anchor="middle">${escapeHtml(period(row))}</text>` : '').join('')
  const areas = bands.map((band, bandIndex) => {
    const segments = [[]]
    rows.forEach((row, index) => {
      if (finite(row[band.low]) && finite(row[band.high])) segments.at(-1).push({ row, index })
      else if (segments.at(-1).length) segments.push([])
    })
    const area = segments.filter(segment => segment.length).map(segment => `${planningChartLine(segment.map(({ row, index }) => [x(index), y(row[band.high])]))} ${planningChartLine(segment.slice().reverse().map(({ row, index }) => [x(index), y(row[band.low])])).replace(/^M/, 'L')} Z`).join(' ')
    return `<g data-chart-series="${series.length + bandIndex}"><path d="${area}" fill="${color(band.color)}" opacity=".6"/></g>`
  }).join('')
  const barSeries = series.filter(item => item.type === 'bar')
  const barWidth = (plot.right - plot.left) / rows.length * 0.76 / Math.max(1, barSeries.length)
  const bars = series.map((item, seriesIndex) => item.type !== 'bar' ? '' : `<g data-chart-series="${seriesIndex}">${rows.map((row, index) => !finite(row[item.key]) ? '' : `<rect x="${x(index) + (barSeries.indexOf(item) - barSeries.length / 2) * barWidth}" y="${Math.min(y(0), y(row[item.key]))}" width="${Math.max(0.2, barWidth - 0.5)}" height="${Math.abs(y(row[item.key]) - y(0))}" fill="${color(item.color)}" rx="1"><title>${escapeHtml(period(row))} · ${escapeHtml(item.label)}: ${escapeHtml(money(row[item.key]))}</title></rect>`).join('')}</g>`).join('')
  const hatchId = `chart-hatch-${title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').toLowerCase().slice(0, 48)}`
  const stackWidth = (plot.right - plot.left) / rows.length * 0.76
  const offsets = rows.map(() => ({ up: 0, down: 0 }))
  const stacks = series.map((item, seriesIndex) => item.type !== 'stack' ? '' : `<g data-chart-series="${seriesIndex}" data-chart-stack="${escapeHtml(item.key)}">${rows.map((row, index) => {
    const value = row[item.key]
    if (!finite(value) || Math.abs(y(value) - y(0)) < 0.05) return ''
    const offset = offsets[index], start = value > 0 ? offset.up : offset.down
    if (value > 0) offset.up += value; else offset.down += value
    const top = Math.min(y(start), y(start + value)), height = Math.abs(y(start + value) - y(start))
    const box = `x="${number(x(index) - stackWidth / 2)}" y="${number(top)}" width="${number(Math.max(0.6, stackWidth))}" height="${number(height)}"`
    return `<rect class="planning-chart-seg" ${box} fill="${color(item.color)}"><title>${escapeHtml(period(row))} · ${escapeHtml(item.label)}: ${escapeHtml(money(stackValue(item, index, row)))}</title></rect>${item.hatch ? `<rect class="planning-chart-seg-hatch" ${box} fill="url(#${hatchId})" pointer-events="none"/>` : ''}`
  }).join('')}</g>`).join('')
  const defs = stackSeries.some(item => item.hatch) ? `<defs><pattern id="${hatchId}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="5" fill="#fff" opacity=".6"/></pattern></defs>` : ''
  // Draw every line above every bar, irrespective of series order.
  const lines = series.map((item, seriesIndex) => item.type === 'bar' || item.type === 'stack' ? '' : `<g data-chart-series="${seriesIndex}">${stackSeries.length ? `<path d="${paths(item.key)}" fill="none" stroke="#fff" stroke-width="${(Number.isFinite(item.width) ? Math.max(1, Math.min(6, item.width)) : 2.5) + 3}" stroke-linejoin="round"/>` : ''}<path d="${paths(item.key)}" fill="none" stroke="${color(item.color)}" stroke-width="${Number.isFinite(item.width) ? Math.max(1, Math.min(6, item.width)) : 2.5}" stroke-dasharray="${dash(item.dash)}"/>${rows.map((row, index) => !finite(row[item.key]) ? '' : `<circle cx="${x(index)}" cy="${y(row[item.key])}" r="${rows.length === 1 ? 3 : 4}" fill="${rows.length === 1 || item.emphasize === true && index === rows.length - 1 ? color(item.color) : 'transparent'}"><title>${escapeHtml(period(row))} · ${escapeHtml(item.label)}: ${escapeHtml(money(row[item.key]))}</title></circle>`).join('')}</g>`).join('')
  const marks = markers.map((marker, markerIndex) => {
    const index = rows.findIndex(row => period(row).slice(0, 4) === String(marker.year))
    return index < 0 ? '' : `<g><line x1="${x(index)}" x2="${x(index)}" y1="${plot.top}" y2="${plot.bottom}" stroke="#64748b" stroke-dasharray="2 4"/>${lifeContext ? '' : `<text x="${x(index)}" y="${18 + markerIndex % 2 * 15}" text-anchor="${index > rows.length * .7 ? 'end' : 'start'}">${escapeHtml(marker.label)} ${escapeHtml(marker.year)}</text>`}</g>`
  }).join('')
  const legend = [...series, ...bands].map((item, index) => item.type === 'stack' ? `<li class="planning-chart-legend__stack"><span class="planning-chart-swatch planning-chart-swatch--stack${item.hatch ? ' planning-chart-swatch--hatch' : ''}" aria-hidden="true" style="--chart-color:${color(item.color)}"></span>${escapeHtml(item.label)}</li>` : `<li><button type="button" data-chart-toggle="${index}" aria-pressed="true" aria-label="Exibir ${escapeHtml(item.label)}"><span class="planning-chart-swatch planning-chart-swatch--${item.type === 'bar' ? 'bar' : item.key ? 'line' : 'band'}" aria-hidden="true" style="--chart-color:${color(item.color)};border-top-style:${item.dash ? 'dashed' : 'solid'}"></span>${escapeHtml(item.label)}</button></li>`).join('')
  const percent = share => `${(share * 100).toLocaleString('pt-BR', { maximumFractionDigits: share < .1 ? 1 : 0 })}%`
  const stackReadout = (item, index, row) => {
    const value = stackValue(item, index, row), positive = stackSum(row, 1)
    const share = positive > 0 && value !== 0 ? ` <small>${value > 0 ? percent(value / positive) : `consome ${percent(-value / positive)}`}</small>` : ''
    return `${escapeHtml(money(value))}${share}`
  }
  const readouts = rows.map((row, index) => `<div data-chart-snapshot="${index}" ${annualReadout && index === initialIndex ? '' : 'hidden'}><h3>${row.year !== undefined ? 'Ano ' : ''}${escapeHtml(period(row))}</h3>${lifeContext?.periods[index] ? `<p class="annual-chart-life">${Number.isFinite(lifeContext.periods[index].age) ? `Idade estimada ${escapeHtml(lifeContext.periods[index].age)} · ` : ''}${escapeHtml(lifeContext.periods[index].phase)} · ${escapeHtml(lifeContext.periodBasis || 'Fechamento do ano')}</p>` : ''}<dl>${[...series, ...bands].map((item, seriesIndex) => `<div data-chart-readout-series="${seriesIndex}"><dt><span class="planning-chart-readout-dot" style="background:${color(item.color)}" aria-hidden="true"></span>${escapeHtml(item.label)}</dt><dd>${item.type === 'stack' ? stackReadout(item, index, row) : item.key && item.monthly ? moneyWithMonthly(value => escapeHtml(money(value)), row[item.key], row.months) : escapeHtml(item.key ? money(row[item.key]) : `${money(row[item.low])} a ${money(row[item.high])}`)}</dd></div>`).join('')}</dl>${financialBreakdown ? renderFinancialYearChange(row, currency) : ''}</div>`).join('')
  const legendHtml = `<ul class="planning-chart-legend" aria-label="Séries do gráfico">${legend}</ul>`
  const table = annualReadout ? `<details class="disclosure annual-chart-table"><summary>Consultar valores de todos os anos</summary><div class="table-scroll" tabindex="0" role="region" aria-label="Tabela: ${escapeHtml(title)}"><table><caption>${escapeHtml(readoutCaption)}</caption><thead><tr><th scope="col">Ano</th>${lifeContext ? '<th scope="col">Idade estimada</th>' : ''}${series.map(item => `<th scope="col">${escapeHtml(item.label)}</th>`).join('')}</tr></thead><tbody>${rows.map((row, index) => `<tr><th scope="row">${escapeHtml(period(row))}</th>${lifeContext ? `<td>${Number.isFinite(lifeContext.periods[index]?.age) ? escapeHtml(lifeContext.periods[index].age) : 'Não informada'}</td>` : ''}${series.map(item => `<td>${escapeHtml(item.monthly ? moneyWithMonthlyText(money, row[item.key], row.months) : money(stackValue(item, index, row)))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : ''
  const kind = stackSeries.length ? 'Barras empilhadas e linhas' : bands.length ? 'Faixas de cenários e linhas' : barSeries.length ? barSeries.length === series.length ? 'Gráfico de barras' : 'Barras e linhas' : 'Gráfico de linhas'
  return `<figure class="planning-chart" data-planning-chart ${annualReadout ? 'data-chart-inline-readout' : ''} ${detailNavigation ? 'data-chart-drilldown' : ''} ${fixedSelection ? `data-chart-selected-index="${initialIndex}" data-chart-index="${initialIndex}"` : ''} data-chart-count="${rows.length}"><div class="planning-chart-head"><figcaption>${escapeHtml(title)}</figcaption><details class="planning-chart-help"><summary aria-label="Como usar o gráfico" title="Como usar o gráfico"><span class="planning-chart-help__glyph" aria-hidden="true">i</span></summary><p>${kind}. Passe o ponteiro, toque ou use as setas para comparar um período. ${stackSeries.length ? 'As partes da barra somam o saldo do ano e não são filtradas. Clique nas linhas da legenda para escondê-las.' : 'Clique na legenda para filtrar séries, sem alterar a escala ou os cálculos.'}</p></details></div>${annualReadout ? legendHtml : ''}${lifeContext ? renderProjectionMilestones(lifeContext.milestones || [], initialIndex) : ''}<div class="planning-chart-stage"><div class="planning-chart-scroll" tabindex="0" role="region" aria-label="${escapeHtml(title)}. Setas esquerda e direita escolhem o período. Home e End vão ao início e ao fim. ${annualReadout ? 'Escape volta ao ano selecionado. Enter ou Espaço fixa o ano.' : detailNavigation ? 'Escape fecha a prévia. Enter ou Espaço fixa o ano na composição.' : 'Escape fecha os valores.'}"><svg viewBox="0 0 ${plot.width} ${plot.height}" role="img" aria-label="${escapeHtml(title)}. ${escapeHtml(kind)}. ${escapeHtml(summary || 'Consulte os valores por período ou a tabela.')}">${defs}${negativeZone ? `<rect x="${plot.left}" y="${y(0)}" width="${plot.right - plot.left}" height="${plot.bottom - y(0)}" fill="#fff0f3"/>` : ''}${grid}${areas}<line class="planning-chart-zero" x1="${plot.left}" x2="${plot.right}" y1="${y(0)}" y2="${y(0)}" stroke="${negativeZone ? '#9a6b00' : '#94a3b8'}" stroke-width="${negativeZone ? 1.5 : 1}"/>${stacks}${bars}${lines}${marks}${ticks}<line data-chart-cursor x1="${x(fixedSelection ? initialIndex : 0)}" x2="${x(fixedSelection ? initialIndex : 0)}" y1="${plot.top}" y2="${plot.bottom}" stroke="#17243b" stroke-dasharray="4 3" visibility="${fixedSelection ? 'visible' : 'hidden'}" pointer-events="none"/></svg></div><div class="planning-chart-readout" data-chart-readout aria-live="polite" aria-atomic="true" ${annualReadout ? '' : 'hidden'}>${annualReadout ? `<p class="annual-readout-context"><strong data-chart-readout-state>Ano selecionado</strong> · ${escapeHtml(readoutCaption)}</p>` : ''}${readouts}</div></div>${annualReadout ? '' : legendHtml}${table}${detailNavigation}</figure>`
}
