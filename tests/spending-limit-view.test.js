import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFinancialReport } from '../src/domain/financial-report.js'
import { panoramaTabs, renderReportDocument } from '../src/features/report/report-view.js'
import { spendingLimitSection, spendingLimitUsageText } from '../src/features/report/spending-limit-view.js'
import { withMaskedMoney } from '../src/features/report/report-text.js'
import { reportFixtureState, reportFixtureToday as today } from './fixtures/report-state.js'

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const row = (category, excess, extra = {}) => ({ categoryId: category, category, planned: 1000, actual: 1000 + excess, excess, unplanned: false, enough: false, ...extra })
const above = {
  status: 'above', basis: 'actual', months: ['2026-01', '2026-02', '2026-03'], currentMonth: null,
  income: 100000, consumption: 71000, debt: 0, limitAmount: 65000, excess: 6000, usage: 0.71,
  parts: { plan: 700, spending: 4000, income: 1300 }, over: [row('Restaurantes', 3000), row('Viagens', 2500)], below: { count: 4, amount: -1500 },
  usageIfOverReturned: 0.655, largest: [{ categoryId: 'housing', category: 'Moradia', amount: 30000, share: 0.3 }]
}
const render = (patch = {}) => spendingLimitSection({ meta: { currency: 'CHF' }, spendingLimit: { ...above, ...patch } })

test('primeiro bloco de Fluxo e gastos, só na tela e fora da numeração', () => {
  const report = buildFinancialReport(reportFixtureState(), { today, goals: null })
  assert.deepEqual(panoramaTabs.find(tab => tab.key === 'gastos').chapters, ['spendingLimit', 'cashFlow', 'spending'])
  const html = renderReportDocument(report)
  assert.match(html, /<section class="[^"]*report-screen-only[^"]*" id="limite-despesas"/)
  assert.ok(html.indexOf('id="limite-despesas"') < html.indexOf('data-report-chapter="cashFlow"'))
  assert.ok(!report.chapterOrder.includes('spendingLimit'))
})

test('o texto do uso não se contradiz perto da fronteira', () => {
  assert.equal(spendingLimitUsageText({ usage: 0.71, status: 'above' }), '71% da renda')
  assert.equal(spendingLimitUsageText({ usage: 0.65001, status: 'above' }), 'pouco mais de 65% da renda')
  assert.equal(spendingLimitUsageText({ usage: 0.65, status: 'near' }), '65% da renda')
  assert.equal(spendingLimitUsageText({ usage: 0.59999, status: 'within' }), 'quase 60% da renda')
  assert.equal(spendingLimitUsageText({ usage: 1.00001, status: 'over-income' }), 'pouco mais de 100% da renda')
})

test('acima do limite: valores, partes, categorias e soma', () => {
  const plain = text(render())
  assert.match(plain, /Limite de despesas: 65% da renda/)
  assert.match(plain, /Acima do limite/)
  assert.match(plain, /As despesas usam 71% da renda, CHF\s6\.000 acima do seu limite\./)
  assert.match(plain, /De onde vem o excesso.*O plano já passava do limite \+CHF\s700 Gastos acima do planejado \+CHF\s4\.000 Renda abaixo da planejada \+CHF\s1\.300 Excesso \+CHF\s6\.000/)
  assert.match(plain, /Categorias acima do planejado.*Restaurantes \+CHF\s3\.000 Viagens \+CHF\s2\.500 Abaixo do planejado em 4 categorias −CHF\s1\.500/)
  assert.match(plain, /Nenhuma categoria cobre o excesso sozinha\. Se todas voltassem ao planejado, o uso seria de 65,5% da renda\./)
  assert.match(plain, /mais rígido que a poupança de 20% do Sumário e a meta padrão de 25% do Pulso/)
  assert.match(render(), /href="\/orcamento\?aba=categorias" data-route/)
})

test('cada estado tem palavra própria, e só acima da renda usa o tom de risco', () => {
  const cases = { within: ['Dentro do limite', 0.5, -15000], near: ['Perto do limite', 0.62, -3000], above: ['Acima do limite', 0.71, 6000], 'over-income': ['Acima da renda', 1.4, 75000] }
  for (const [status, [label, usage, excess]] of Object.entries(cases)) {
    const html = render({ status, usage, excess })
    assert.match(text(html), new RegExp(label))
    assert.equal(/report-status--risk/.test(html), status === 'over-income', status)
    if (excess < 0) {
      assert.match(text(html), /Restam CHF\s[\d.]+ até o seu limite\./)
      assert.doesNotMatch(html, /De onde vem o excesso|Categorias acima do planejado/)
    }
  }
})

test('acima de 100%, a barra fica cheia e o texto traz o valor real', () => {
  const html = render({ status: 'over-income', usage: 1.4, excess: 75000, consumption: 140000 })
  assert.match(html, /spending-limit__over" style="left:65%;width:35%"/)
  assert.match(text(html), /As despesas passaram da renda: usam 140% da renda\./)
})

test('sem receita: orientação e nenhuma barra', () => {
  const html = render({ status: 'unavailable', usage: null, income: 0, limitAmount: 0, parts: null, over: [], largest: [] })
  assert.match(text(html), /Sem receita no período\. Cadastre as receitas para medir o limite\./)
  assert.doesNotMatch(html, /spending-limit__track/)
})

test('partes negativas têm rótulo próprio; parte zero some', () => {
  const plain = text(render({ parts: { plan: -500, spending: 6500, income: 0 } }))
  assert.match(plain, /O plano ficava abaixo do limite −CHF\s500/)
  assert.doesNotMatch(plain, /Renda (abaixo|acima) da planejada/)
  assert.match(text(render({ parts: { plan: 7000, spending: -500, income: -500 } })), /Gastos abaixo do planejado −CHF\s500 Renda acima da planejada −CHF\s500/)
})

test('uma categoria que basta é citada pelo nome', () => {
  const plain = text(render({ over: [row('Viagens', 6000, { enough: true }), row('Lazer', 100)] }))
  assert.match(plain, /Voltar Viagens ao planejado bastaria para ficar no limite\./)
  assert.doesNotMatch(plain, /Nenhuma categoria cobre/)
})

test('sem divisão: maiores gastos e a frase de que peso não é excesso', () => {
  const plain = text(render({ basis: 'planned', parts: null, over: [], below: { count: 0, amount: 0 }, usageIfOverReturned: null }))
  assert.match(plain, /Pelo plano do ano\. Ainda não há meses realizados completos\./)
  assert.match(plain, /Maiores gastos.*Moradia CHF\s30\.000 30% da renda/)
  assert.match(plain, /Peso não é excesso: o limite vale para o total\./)
  assert.doesNotMatch(plain, /De onde vem o excesso/)
})

test('avisos da base só nas suas condições', () => {
  const warnings = /em andamento|pode distorcer|parcelas/i
  assert.doesNotMatch(text(render()), warnings)
  assert.match(text(render({ currentMonth: '2026-10' })), /Inclui outubro de 2026, em andamento\. O resultado ainda pode mudar\./)
  assert.match(text(render({ months: ['2026-01'] })), /Só 1 mês realizado: uma conta anual pode distorcer o resultado\./)
  assert.match(text(render({ months: ['2026-01', '2026-02'] })), /Só 2 meses realizados/)
  assert.match(text(render({ debt: 100 })), /Parcelas de dívidas e consórcios contam como despesa/)
})

test('nomes digitados são escapados', () => {
  const hostile = '<img src=x onerror="alert(1)">'
  const html = render({ over: [row(hostile, 6000, { enough: true })] }) + render({ parts: null, over: [], largest: [{ categoryId: 'x', category: hostile, amount: 10, share: 0.1 }] })
  assert.doesNotMatch(html, /<img/)
  assert.match(html, /&lt;img/)
})

test('valores ocultos: só o dinheiro é mascarado', () => {
  const plain = text(withMaskedMoney(true, () => render()))
  assert.doesNotMatch(plain, /CHF\s?[−+]?\d/)
  assert.match(plain, /71% da renda/)
  assert.match(plain, /Restaurantes/)
})

test('acessibilidade: barra oculta do leitor, sem alerta ao abrir a página', () => {
  const html = render()
  assert.match(html, /class="spending-limit__bar" aria-hidden="true"/)
  assert.doesNotMatch(html, /role="alert"/)
})

test('diferença de centavos não vira "CHF 0", e o limite exato é dito', () => {
  assert.match(text(render({ usage: 0.65001, excess: 0.01 })), /usam pouco mais de 65% da renda, menos de CHF\s1 acima do seu limite\./)
  assert.match(text(render({ status: 'near', usage: 0.65, excess: 0 })), /usam 65% da renda, exatamente o seu limite\./)
})

test('perto da fronteira, nenhuma frase arredonda para o outro lado do limite', () => {
  assert.equal(spendingLimitUsageText({ usage: 0.6497, status: 'near' }), 'quase 65% da renda')
  assert.match(text(render({ usageIfOverReturned: 0.6503 })), /o uso seria de pouco mais de 65% da renda\./)
  assert.match(text(render({ usageIfOverReturned: 0.655 })), /o uso seria de 65,5% da renda\./)
  assert.match(text(render({ usage: 0.65003, excess: 0.3 })), /Excesso menos de CHF\s1 /)
})
