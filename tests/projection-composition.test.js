import test from 'node:test'
import assert from 'node:assert/strict'
import { allocationComposition, originComposition, projectionComposition, roundToTotal } from '../src/domain/projection-composition.js'
import { planningChart } from '../src/shared/planning-chart.js'

// Rows that follow the annual identity: change = budget + returns + pension − tax.
function rows() {
  const flows = [
    { year: '2026', freeCashFlow: 12000, financialReturn: 4000, pensionCredits: 3000, withdrawalTax: 0 },
    { year: '2027', freeCashFlow: 8000, financialReturn: 5000, pensionCredits: 3000, withdrawalTax: 0 },
    { year: '2028', freeCashFlow: -30000, financialReturn: 4500, pensionCredits: 0, withdrawalTax: 1200 },
    { year: '2029', freeCashFlow: -35000, financialReturn: -2000, pensionCredits: 0, withdrawalTax: 900 }
  ]
  let balance = 100000
  return flows.map(flow => {
    const previousFinancial = balance
    balance += flow.freeCashFlow + flow.financialReturn + flow.pensionCredits - flow.withdrawalTax
    return { ...flow, previousFinancial, financialAssets: balance, liquidAssets: balance - 6000 }
  })
}
const sum = (row, keys) => keys.reduce((total, key) => total + row[key], 0)
const originKeys = ['originOpening', 'originPension', 'originSavings', 'originReturns', 'originWithdrawals', 'originTax']

test('origem acumula partida, sobras, saques, rendimentos, previdência e imposto e fecha com o saldo de cada ano', () => {
  const real = rows()
  const origin = originComposition(real)
  origin.forEach((row, index) => assert.ok(Math.abs(sum(row, originKeys) - real[index].financialAssets) < 1e-6))
  assert.deepEqual(origin.at(-1), { originOpening: 100000, originPension: 6000, originSavings: 20000, originReturns: 11500, originWithdrawals: -65000, originTax: -2100 })
  // Saques nunca entram como sobra negativa: a sobra acumulada não diminui.
  assert.equal(origin[2].originSavings, 20000)
})

test('origem na base nominal converte a origem real pelo índice do ano e soma o saldo nominal', () => {
  const real = rows()
  const display = real.map((row, index) => ({ ...row, priceBasis: 'nominal', priceFactor: 1.03 ** index, financialAssets: row.financialAssets * 1.03 ** index }))
  const origin = originComposition(real, display)
  origin.forEach((row, index) => assert.ok(Math.abs(sum(row, originKeys) - display[index].financialAssets) < 1e-6))
  assert.ok(Math.abs(origin[3].originOpening - 100000 * 1.03 ** 3) < 1e-6)
  // Base real ignora o índice, mesmo quando ele vem na linha.
  assert.equal(originComposition(real, real.map(row => ({ ...row, priceBasis: 'real', priceFactor: 2 })))[0].originOpening, 100000)
})

test('origem recusa linhas que não fecham e dados incompletos', () => {
  const broken = rows()
  broken[1].financialAssets += 10
  assert.throws(() => originComposition(broken), /não fecha/)
  assert.equal(originComposition([]), null)
  assert.equal(originComposition([{ ...rows()[0], financialReturn: NaN }]), null)
})

test('alocação soma por classe, separa caixa do planejamento positivo e déficit negativo', () => {
  const display = [
    { financialAssets: 90000, wealthBreakdown: { financial: [
      { id: 'opening:a', kind: 'fixed-income', amount: 50000 }, { id: 'opening:b', kind: 'equity', amount: 30000 },
      { id: 'opening:c', kind: 'pension', amount: 5000 }, { id: 'opening:d', kind: 'cash', amount: 1000 },
      { id: 'opening:e', kind: 'other-investment', amount: 500 }, { id: 'projected-cash', kind: 'cash', amount: 3500 }] } },
    { financialAssets: -2000, wealthBreakdown: { financial: [{ id: 'opening:a', kind: 'fixed-income', amount: 0 }, { id: 'projected-cash', kind: 'cash', amount: -2000 }] } }
  ]
  const [first, second] = allocationComposition(display)
  assert.equal(first.allocFixed, 50000)
  assert.equal(first.allocEquity, 30000)
  assert.equal(first.allocPension, 5000)
  assert.equal(first.allocCash, 1000)
  assert.equal(first.allocOther, 500)
  assert.equal(first.allocUnallocated, 3500)
  assert.equal(first.allocDeficit, 0)
  assert.equal(second.allocDeficit, -2000)
  assert.equal(allocationComposition([{ financialAssets: 1 }]), null)
  display[0].financialAssets += 5
  assert.throws(() => allocationComposition(display), /não fecha/)
})

test('composição mostra só as parcelas com valor e as linhas recebem as parcelas', () => {
  const real = rows().map(row => ({ ...row, withdrawalTax: 0, financialAssets: row.financialAssets + 0 }))
  let balance = 100000
  for (const row of real) { row.previousFinancial = balance; balance += row.freeCashFlow + row.financialReturn + row.pensionCredits; row.financialAssets = balance }
  const result = projectionComposition('origin', real, real)
  assert.deepEqual(result.segments.map(segment => segment.key), ['originOpening', 'originPension', 'originSavings', 'originReturns', 'originWithdrawals'])
  assert.equal(result.rows[0].year, '2026')
  assert.ok(result.segments.every(segment => !('match' in segment)))
  assert.equal(projectionComposition('allocation', real, real), null)
})

test('arredondamento por maiores restos fecha no total arredondado, inclusive com negativos', () => {
  for (const values of [[0.4, 0.4, 0.4], [10.6, -3.3, 2.2, 0.5], [-0.2, -0.2, 99.9]]) {
    const out = roundToTotal(values)
    assert.equal(out.reduce((a, b) => a + b, 0), Math.round(values.reduce((a, b) => a + b, 0)))
    out.forEach((value, index) => assert.ok(Math.abs(value - values[index]) < 1))
  }
})

test('gráfico com barras empilhadas: pilha fixa na legenda, hachura própria e leitura que soma o total', () => {
  const real = rows()
  const { rows: chartRows, segments } = projectionComposition('origin', real, real)
  const html = planningChart({ title: 'Patrimônio de teste', rows: chartRows, currency: 'CHF', annualReadout: true, selectedYear: '2029', summary: 'Resumo de teste.',
    series: [...segments.map(segment => ({ ...segment, type: 'stack' })), { key: 'financialAssets', label: 'Patrimônio financeiro', color: '#17243b' }] })
  assert.match(html, /aria-label="Patrimônio de teste\. Barras empilhadas e linhas\. Resumo de teste\."/)
  assert.equal((html.match(/data-chart-toggle=/g) || []).length, 1, 'só a linha filtra')
  assert.equal((html.match(/planning-chart-legend__stack/g) || []).length, segments.length)
  assert.match(html, /<pattern id="chart-hatch-patrimonio-de-teste"/)
  assert.match(html, /fill="url\(#chart-hatch-patrimonio-de-teste\)"/)
  assert.equal((html.match(/data-chart-stack="originWithdrawals"/g) || []).length, 1)
  // 2029: rendimentos acumulados 11.500 entre entradas de 137.500; saques consomem parte.
  const snapshot = html.match(/<div data-chart-snapshot="3"[\s\S]*?<\/dl>/)[0]
  assert.match(snapshot, /Rendimentos reais acumulados<\/dt><dd>CHF\s11\.500 <small>8,4%<\/small>/)
  assert.match(snapshot, /Saques para cobrir o orçamento<\/dt><dd>−?-?CHF\s65\.000 <small>consome 47%<\/small>|Saques para cobrir o orçamento<\/dt><dd>[^<]*65\.000 <small>consome 47%<\/small>/)
  assert.equal(planningChart({ title: 'x', rows: chartRows, hidden: true, series: [] }), '<p>Valores ocultos. Gráfico oculto.</p>')
})
