import test from 'node:test'
import assert from 'node:assert/strict'
import { balanceChartModel } from '../src/domain/balance-chart.js'
import { calculatedReturn } from '../src/domain/calculated-return.js'
import { renderBalanceHistory } from '../src/shared/balance-history-chart.js'

const history = [
  { date: '2025-01-01', amount: 1000 },
  { date: '2025-07-01', amount: 1100 },
  { date: '2025-10-01', amount: 1045, flow: 0 },
  { date: '2026-01-01', amount: 1300, flow: 150, estimated: true }
]

test('invested is the first balance plus the accumulated flow', () => {
  const model = balanceChartModel(history)
  assert.deepEqual(model.points.map(point => point.invested), [1000, 1000, 1000, 1150])
  assert.equal(model.points.at(-1).gain, 150)
})

test('drawdown is never positive, starts at zero and recovers', () => {
  const model = balanceChartModel(history)
  assert.equal(model.points[0].drawdown, 0)
  assert.ok(model.points.every(point => point.drawdown <= 0))
  assert.ok(model.points[2].drawdown < 0)
  assert.ok(Math.abs(model.points[2].drawdown - (1045 / 1100 - 1)) < 1e-9)
  assert.equal(model.maxDrawdown.from, '2025-07-01')
  assert.equal(model.maxDrawdown.to, '2025-10-01')
})

test('the last index matches the calculated rate once annualized', () => {
  const model = balanceChartModel(history)
  const result = calculatedReturn(history)
  const days = Math.round((Date.parse('2026-01-01') - Date.parse('2025-01-01')) / 86400000)
  assert.ok(Math.abs(Math.pow(model.points.at(-1).index, 365 / days) - 1 - result.nominal) < 1e-9)
})

test('no chart before two balances, drawdown only from three', () => {
  assert.equal(balanceChartModel([{ date: '2026-01-01', amount: 1 }]).hasDrawdown, false)
  assert.equal(balanceChartModel(history.slice(0, 2)).hasDrawdown, false)
  assert.ok(!renderBalanceHistory([], {}).includes('<svg'))
  assert.ok(!renderBalanceHistory(history.slice(0, 1), {}).includes('<svg'))
  const two = renderBalanceHistory(history.slice(0, 2), {})
  assert.equal((two.match(/<svg/g) || []).length, 1)
  assert.match(two, /precisa de 3 saldos/)
  assert.equal((renderBalanceHistory(history, {}).match(/<svg/g) || []).length, 2)
})

test('estimated flow is dashed, has a diamond marker and is named in text', () => {
  const html = renderBalanceHistory(history, { currency: 'BRL' })
  assert.match(html, /stroke-dasharray="6 4"/)
  assert.match(html, /balance-chart__diamond/)
  assert.match(html, /fluxo estimado/)
  assert.match(html, /<td>estimado<\/td>/)
})

test('hidden values draw no balance chart and the drop chart has no currency', () => {
  const html = renderBalanceHistory(history, { currency: 'BRL', hidden: true })
  assert.equal((html.match(/<svg/g) || []).length, 1)
  assert.match(html, /Valores ocultos/)
  assert.ok(!/R\$|BRL|1\.\d{3}/.test(html))
})

test('every marker is focusable, charts have a text summary and the table a caption', () => {
  const html = renderBalanceHistory(history, { currency: 'BRL' })
  assert.equal((html.match(/data-balance-point/g) || []).length, 8)
  assert.equal((html.match(/tabindex="0" role="button"/g) || []).length, 8)
  assert.equal((html.match(/role="img" aria-label="[^"]+"/g) || []).length, 2)
  assert.match(html, /<caption class="sr-only">/)
  assert.match(html, /scope="col"/)
})

const daily = (count, start = '2026-01-01') => Array.from({ length: count }, (_, index) => ({ date: new Date(Date.parse(start) + index * 86400000 * 7).toISOString().slice(0, 10), amount: 1000 + index, flow: 0 }))

test('the summed portfolio keeps every date; one investment keeps 36', () => {
  assert.equal(balanceChartModel(daily(45)).count, 36)
  assert.equal(balanceChartModel(daily(45), { limit: Infinity }).count, 45)
  const html = renderBalanceHistory(daily(45), { limit: Infinity, unit: 'datas', currency: 'CHF' })
  assert.match(html, /· 45 datas, de 01\/2026 a 11\/2026<\/summary>/)
})

test('a holding joining the portfolio is not a gain in the drop chart, as in calculatedReturn', () => {
  const rows = [{ date: '2025-01-01', amount: 1000, flow: 0 }, { date: '2025-07-01', amount: 2100, flow: 1000, entry: 1000 }, { date: '2026-01-01', amount: 2000, flow: 0 }]
  const model = balanceChartModel(rows)
  assert.ok(Math.abs(model.points[1].index - 1.1) < 1e-12)
  const result = calculatedReturn(rows)
  assert.ok(Math.abs(Math.pow(model.points.at(-1).index, 365 / result.days) - 1 - result.nominal) < 1e-9)
})

test('crowded dates: smaller dots and x labels that never overlap', () => {
  const rows = [{ date: '2023-12-01', amount: 1000, flow: 0 }, ...daily(10, '2026-09-01').map(row => ({ ...row, date: row.date }))]
  const svg = renderBalanceHistory(rows, { currency: 'CHF' }).match(/<svg[\s\S]*?<\/svg>/)[0]
  assert.match(svg, /r="3" class="balance-chart__dot"/)
  assert.doesNotMatch(svg, /r="4\.5" class="balance-chart__dot"/)
  const ticks = [...svg.matchAll(/<text x="([\d.]+)" y="192" text-anchor="(\w+)" class="balance-chart__tick">(\d{2}\/\d{4})<\/text>/g)]
  assert.deepEqual(ticks.map(tick => tick[3]), ['12/2023', '11/2026'])
  // Evenly spread dates keep the middle label, picked by time.
  const even = renderBalanceHistory(daily(9, '2025-01-01').map((row, index) => ({ ...row, date: `${2025 + Math.floor(index / 4)}-${String(index % 4 * 3 + 1).padStart(2, '0')}-01` })), { currency: 'CHF' })
  assert.equal([...even.matchAll(/y="192" text-anchor="middle"/g)].length, 1)
})

test('a period restarts the amount invested and names the gain of the period', () => {
  const rows = [{ date: '2025-07-01', amount: 1100, flow: 0 }, { date: '2025-10-01', amount: 1045, flow: 0 }, { date: '2026-01-01', amount: 1300, flow: 150 }]
  const html = renderBalanceHistory(rows, { currency: 'CHF', period: '2025-07-01', toolbar: '<div data-toolbar></div>' })
  assert.match(html, /<\/summary><div data-toolbar><\/div>/)
  assert.match(html, /rendimento no período ▲/)
  assert.match(html, /No período, o aportado parte do saldo de 01\/07\/2025 e soma as aplicações e os resgates seguintes\./)
  assert.match(html, /<th scope="col">Rendimento no período<\/th>/)
  assert.match(html, /Maior queda no período:/)
  assert.doesNotMatch(html, /rendimento acumulado/i)
  const whole = renderBalanceHistory(rows, { currency: 'CHF' })
  assert.match(whole, /rendimento acumulado/)
  assert.doesNotMatch(whole, /no período/)
})

test('no text leaves the chart: y labels without currency fit the left gutter, direct labels sit in the right one', () => {
  const rows = [{ date: '2023-12-01', amount: 120000, flow: 0 }, { date: '2026-09-01', amount: 1180000, flow: 1000000, entry: 1000000 }, { date: '2026-11-01', amount: 1200000, flow: 0 }]
  const html = renderBalanceHistory(rows, { currency: 'CHF' })
  const svg = html.match(/<svg[\s\S]*?<\/svg>/)[0]
  const texts = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.-]+)" text-anchor="(\w+)" class="balance-chart__(tick|direct)">([^<]+)<\/text>/g)].map(match => ({ x: Number(match[1]), y: Number(match[2]), anchor: match[3], text: match[5] }))
  assert.deepEqual(texts.filter(item => item.anchor === 'end' && /mil|mi$|^0$/.test(item.text)).map(item => item.text), ['0', '600\u00a0mil', '1,2\u00a0mi'])
  // The point readouts keep the currency; the axis labels do not.
  assert.ok(texts.every(item => !/CHF/.test(item.text)))
  assert.match(html, /<strong>Saldo e valor aportado, em CHF<\/strong>/)
  // Width per character: 6.8 for the axis (measured near 6 in the browser), 7.4 for the bold direct labels.
  for (const item of texts) {
    const width = item.text.length * (['Saldo', 'Aportado'].includes(item.text) ? 7.4 : 6.8)
    const left = item.anchor === 'start' ? item.x : item.anchor === 'end' ? item.x - width : item.x - width / 2
    assert.ok(left >= 0 && left + width <= 360, `${item.text} em ${left.toFixed(1)}..${(left + width).toFixed(1)}`)
    assert.ok(item.y >= 10 && item.y <= 200, `${item.text} em y=${item.y}`)
  }
  const saldo = texts.find(item => item.text === 'Saldo'), aportado = texts.find(item => item.text === 'Aportado')
  assert.ok(Math.abs(saldo.y - aportado.y) >= 17, 'Saldo e Aportado a uma linha de distância')
  assert.ok(saldo.x > 340 - 70, 'rótulos diretos fora da área dos pontos')
  // The entry of a holding: a triangle on the axis, in the legend, the readout and the table.
  assert.equal([...svg.matchAll(/class="balance-chart__entry"/g)].length, 1)
  assert.match(html, /Triângulo no eixo: entrada de investimento na carteira/)
  assert.match(html, /entrada de investimento na carteira, CHF\s1\.000\.000/)
  assert.match(html, /<td>entrada na carteira<\/td>/)
  // Hidden values: no currency in the caption either.
  assert.doesNotMatch(renderBalanceHistory(rows, { currency: 'CHF', hidden: true }), /CHF/)
})
