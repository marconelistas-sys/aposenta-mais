import test from 'node:test'
import assert from 'node:assert/strict'
import { createExportableState } from '../src/app/state-storage.js'
import { buildFinancialReport, reportChapters } from '../src/domain/financial-report.js'
import { confidenceStatus } from '../src/domain/goals-planning.js'
import { bridgeRows, categorySegments, divergingRows, fanChart, quotaRows, segmentedBar, statusBadge } from '../src/features/report/report-charts.js'
import { chapterNumber, chapterTitles, compactReference, panoramaTabs, renderReportDocument, renderReportScreen, reportDocumentTitle, reportPageStyle } from '../src/features/report/report-view.js'
import { withMaskedMoney } from '../src/features/report/report-text.js'
import { retirementMultiple, retirementMultipleSensitivity } from '../src/domain/retirement-multiple.js'
import { bundledEconomicIndicators } from '../src/shared/economic-indicators.js'
import { readFileSync } from 'node:fs'
import { pageTabState } from '../src/shared/page-tabs.js'
import { printReport, reportView } from '../src/features/report/report.js'
import { groupedNavigation } from '../src/app/navigation.js'
import { state } from '../src/app/state.js'
import { reportFixtureState, reportFixtureToday as today } from './fixtures/report-state.js'

// Synthetic goals result, so the test does not run the Monte Carlo.
const goals = probability => ({ probability, status: confidenceStatus(probability), target: 0.8, tiers: [{ priority: 'essential', probability, count: 1, firstShortfall: null }], levers: { saving: { status: 'needed', monthly: 1370 }, spending: { status: 'needed', share: 0.108, monthly: 790 }, retirement: { status: 'unreachable' }, flexibleGoals: { status: 'unavailable' } }, legacy: { p10: -1000, p50: 20000, p90: 90000, year: '2075' }, reserves: null, balance: null, settings: { simulations: 50 } })

const hostile = '<img src=x onerror="alert(1)">'
const fixture = reportFixtureState()
fixture.plan.investments[1] = { ...fixture.plan.investments[1], name: `ETF ${hostile}` }
fixture.cashFlow.commitments = fixture.cashFlow.commitments.map(item => ({ ...item, name: `Carro ${hostile}` }))
const report = buildFinancialReport(fixture, { today, goals: goals(0.48) })
const html = renderReportDocument(report)
const textOf = markup => markup.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ')

test('o documento traz capa, sumário e os capítulos na ordem do modelo, sem <details>', () => {
  const order = [...html.matchAll(/data-report-chapter="([a-zA-Z]+)"/g)].map(match => match[1])
  assert.deepEqual(order, ['summary', ...reportChapters])
  for (const key of reportChapters) assert.match(html, new RegExp(`<h2 id="report-${key}-title"[^>]*>${chapterTitles[key]}</h2>`))
  assert.doesNotMatch(html, /<details/)
  assert.match(html, /data-report-cover/)
  assert.match(html, /<h2 id="report-title" class="report-cover__heading"/)
  assert.doesNotMatch(html, /<h1/, 'o h1 é o da tela (Panorama financeiro)')
  // Long chapters start a new A4 page; short ones continue on the sheet before.
  // Page budget of 14 A4 pages: the real portfolio opens a page; the retirement multiple, retirement and appendix flow.
  for (const key of ['cashFlow', 'spending', 'balanceSheet', 'portfolioReality']) assert.match(html, new RegExp(`class="report-chapter report-chapter--page" data-report-chapter="${key}"`), key)
  for (const key of ['retirementMultiple', 'retirement', 'appendix']) assert.match(html, new RegExp(`class="report-chapter report-chapter--flow" data-report-chapter="${key}"`), key)
})

test('textos do modelo resolvidos: sem {chave}, NaN, undefined ou hífen como sinal', () => {
  const text = textOf(html)
  assert.doesNotMatch(text, /\{[a-zA-Z]+\}/)
  assert.doesNotMatch(text, /NaN|undefined|Infinity|\[object Object\]/)
  assert.doesNotMatch(text, /-CHF|-\d+(,\d+)?%/)
  assert.doesNotMatch(text, /CHF\s?\d{1,3}(\.\d{3})*,\d{2}/, 'sem centavos em totais e projeções')
  assert.match(text, /−CHF/)
})

test('nomes digitados são escapados em todos os capítulos', () => {
  assert.doesNotMatch(html, /<img src=x/)
  assert.match(html, /ETF &lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/)
  assert.match(html, /Carro &lt;img/)
})

test('grade de indicadores: estado com ícone e rótulo, valor, frase e limites', () => {
  const cards = [...html.matchAll(/<li class="report-indicator report-indicator--(\w+)" data-report-indicator="(\w+)">([\s\S]*?)<\/li>/g)]
  assert.equal(cards.length, 11)
  for (const [, status, id, body] of cards) {
    const indicator = report.indicators.find(row => row.id === id)
    assert.equal(status, indicator.status, id)
    assert.match(body, new RegExp(`report-status--${status}"><span class="report-status__icon" aria-hidden="true">[^<]+</span>[A-Za-zçã ]+</span>`), id)
    assert.match(body, /report-indicator__sentence/)
    assert.match(body, /report-indicator__reference">(Ok|Uma classe)/)
  }
  assert.equal(compactReference('Ok ≥ 20% · Atenção 10% a 20%. Aportes contam.'), 'Ok ≥ 20% · Atenção 10% a 20%.')
  assert.match(html, /class="report-findings"/)
  assert.equal((html.match(/class="report-finding /g) || []).length, report.findings.length)
  assert.equal((html.match(/class="report-action"/g) || []).length, report.actions.length)
})

test('cada figura tem título-conclusão, Como ler e Fonte', () => {
  const figures = [...html.matchAll(/<figure class="report-figure[^"]*"[^>]*>([\s\S]*?)<\/figure>/g)].map(match => match[1])
  assert.ok(figures.length >= 12, `${figures.length} figuras`)
  for (const body of figures) {
    assert.match(body, /^<figcaption class="report-figure__title">[^<]{8,}/)
    assert.match(body, /<dt>Fonte<\/dt>/)
  }
  assert.ok(figures.filter(body => /<dt>Como ler<\/dt>/.test(body)).length >= 10)
  assert.match(html, /Patrimônio líquido de CHF [\d.]+ em out\/26/, 'linha do histórico com 6 fotos')
  assert.match(html, /Cenário base: patrimônio financeiro/, 'sem as faixas, mostra o cenário base')
  assert.match(reportPageStyle(report), /^@page \{ size: A4; margin: 14mm 16mm 18mm; @bottom-left \{ content: "Planejador Financeiro · Relatório financeiro · data-base outubro de 2026 · CHF";/)
  assert.match(reportPageStyle(report), /counter\(page\) " de " counter\(pages\)/)
})

test('estado vazio explícito em cada capítulo sem dados', () => {
  const empty = buildFinancialReport(createExportableState({ currency: 'BRL', isDemo: false, plan: { currentAge: 40, retirementAge: 65, targetAge: 90, currentAssets: 0, monthlyContribution: 0, horizonReferenceMonth: '2026-11', retirementMonth: '2051-11', investments: [] }, cashFlow: { referenceMonth: '2026-10', items: [], commitments: [] } }), { today, goals: null })
  const markup = renderReportDocument(empty)
  for (const key of reportChapters.filter(key => !['checklist', 'appendix', 'retirementMultiple'].includes(key))) {
    const section = markup.match(new RegExp(`data-report-chapter="${key}"[\\s\\S]*?</section>`))[0]
    assert.match(section, /class="report-empty"/, key)
  }
  // Without budget and portfolio, the multiple falls back to the desired income of Meu plano.
  const multiple = markup.match(/data-report-chapter="retirementMultiple"[\s\S]*?<\/section>/)[0]
  assert.equal(empty.retirementMultiple.basis, 'plan')
  assert.match(multiple, /<dt>Base<\/dt><dd>Renda desejada de Meu plano<\/dd>/)
  assert.equal((multiple.match(/data-report-scenario=/g) || []).length, 3)
  assert.match(markup, /Nenhum indicador em atenção ou risco/)
  assert.equal((markup.match(/report-indicator--unavailable/g) || []).length, 11)
  assert.doesNotMatch(textOf(markup), /\{[a-zA-Z]+\}|NaN|undefined/)
  assert.match(markup, /class="report-chapter report-chapter--flow report-chapter--empty" data-report-chapter="cashFlow"/, 'capítulo vazio não ocupa página inteira')
})

test('tela: carregamento, faixas em cálculo, erro e valores ocultos', () => {
  const loading = renderReportScreen({ status: 'running', step: 'goals' })
  assert.match(loading, /etapa 1 de 3/)
  assert.match(loading, /data-report-print disabled/)
  assert.doesNotMatch(loading, /data-report[ >]/)
  const partial = renderReportScreen({ status: 'partial', step: 'risk', report })
  assert.doesNotMatch(partial, /data-report-print disabled/)
  assert.match(partial, /Se salvar o PDF agora, ele sai com o cenário base/)
  assert.match(partial, /Calculando as faixas P10 a P90/)
  assert.match(partial, /não é enviado a nenhum servidor/)
  assert.match(partial, /Cabeçalhos e rodapés/)
  const failed = renderReportScreen({ status: 'error', error: 'Horizonte inválido.' })
  assert.match(failed, /data-report-retry/)
  assert.match(failed, /Horizonte inválido\./)
  // Values hidden: the Panorama still shows, every amount masked; only the PDF is blocked.
  const hidden = renderReportScreen({ status: 'complete', report, hidden: true })
  assert.match(hidden, /data-report-print disabled/)
  assert.match(hidden, /data-toggle-values/)
  assert.match(hidden, /nunca sai com valores mascarados/)
  assert.match(hidden, /data-report aria-labelledby/)
  assert.equal((hidden.match(/data-page-tab="panorama:/g) || []).length, 8)
  assert.match(hidden, /CHF •••••/)
  assert.doesNotMatch(textOf(hidden), /CHF\s?[−+]?\d/)
  assert.match(renderReportScreen({ status: 'complete', report }), /CHF\s?[−+]?\d/, 'sem máscara depois de mostrar os valores')
  const hiddenLoading = renderReportScreen({ status: 'running', step: 'report', hidden: true })
  assert.match(hiddenLoading, /etapa 2 de 3/)
  assert.equal(reportDocumentTitle(report), 'Planejador Financeiro - Relatório 2026-10')
})

test('gráficos: zero neutro, vermelho só material, ponte e categorias com Outros', () => {
  const rows = divergingRows({ currency: 'CHF', caption: 'x', rows: [
    { category: 'Lazer', delta: 1300, deltaPercent: 0.43, plannedToDate: 3000, actual: 4300, material: true },
    { category: 'Mercado', delta: 670, deltaPercent: 0.07, plannedToDate: 9000, actual: 9670, material: false },
    { category: 'Moradia', delta: 0, deltaPercent: 0, plannedToDate: 100, actual: 100, material: false },
    { category: 'Transporte', delta: -200, deltaPercent: -0.05, plannedToDate: 3800, actual: 3600, material: false }
  ] })
  assert.match(rows, /report-rowchart__row--unfavorable[\s\S]*?Lazer[\s\S]*?Bem acima do plano/)
  assert.match(rows, /report-rowchart__row--muted[\s\S]*?Mercado[\s\S]*?\+CHF\s670[\s\S]*?Pouco acima do plano/)
  assert.match(rows, /report-rowchart__row--favorable[\s\S]*?Transporte[\s\S]*?−CHF\s200[\s\S]*?Abaixo do plano/)
  assert.match(rows, /◀ gastou menos[\s\S]*?gastou mais ▶/, 'com categoria abaixo do plano, o zero fica no centro')
  assert.match(rows, /Iguais ao plano<\/strong> \(1\): Moradia\./, 'zero não é desenhado como desvio')
  assert.doesNotMatch(rows, /report-rowchart__row--neutral/)
  assert.equal((rows.match(/report-bar--unfavorable/g) || []).length, 1)
  const bridge = bridgeRows({ currency: 'CHF', caption: 'p', steps: [{ key: 'a', label: 'Início', kind: 'total', value: 100 }, { key: 'b', label: 'Zero', kind: 'delta', value: 0 }, { key: 'c', label: 'Perda', kind: 'delta', value: -40 }, { key: 'd', label: 'Fim', kind: 'total', value: 60 }] })
  assert.match(bridge, /report-rowchart__mark/)
  assert.match(bridge, /report-num--neutral">CHF\s0</)
  assert.match(bridge, /report-num--unfavorable">−CHF\s40/)
  const many = categorySegments(['a', 'b', 'c', 'd', 'e', 'f', 'other'].map((key, index) => ({ key, label: key.toUpperCase(), amount: 10 + index, share: 0.1 })))
  assert.deepEqual(many.map(row => row.slot), [1, 2, 3, 4, 5, 'other'])
  assert.equal(many.at(-1).label, 'Outros: F, OTHER')
  const bar = segmentedBar({ segments: [{ key: 'x', label: `Nome ${hostile}`, amount: 50, share: 0.5 }, { key: 'y', label: 'Y', amount: 50, share: 0.5 }], currency: 'CHF', label: 'Teste' })
  assert.match(bar, /report-stack__bar" aria-hidden="true"/)
  assert.match(bar, /Nome &lt;img/)
  assert.equal((bar.match(/<li>/g) || []).length, 2)
  assert.match(quotaRows({ currency: 'CHF', caption: 'q', rows: [{ category: 'Lazer', usedShare: 1.2, elapsedShare: 0.83, status: 'exceeded', actual: 4300, annualPlanned: 3600 }] }), /Estourou a cota/)
  const fan = fanChart({ currency: 'CHF', retirementYear: 2027, label: 'Leque', series: [{ year: 2026, p10: -10, p25: 0, p50: 10, p75: 20, p90: 30 }, { year: 2027, p10: -20, p25: 0, p50: 15, p75: 30, p90: 50 }] })
  assert.match(fan, /role="img" aria-label="Leque"/)
  assert.match(fan, /report-svg-grid--zero/)
  assert.match(fan, /Aposentadoria 2027/)
  assert.match(fan, /Inferior \(P10\) em 2027<\/span><strong>−CHF 20/)
  assert.match(statusBadge('attention'), /aria-hidden="true">!<\/span>Atenção/)
})

test('Panorama no grupo Entender; PDF só pelo botão e bloqueado com valores ocultos', () => {
  const understand = groupedNavigation().find(group => group.title === 'Entender')
  assert.deepEqual(understand.items.map(item => item.href), ['/', '/panorama', '/conteudos'])
  const calls = []
  const view = { print: () => calls.push('print') }
  const previous = { hidden: state.valuesHidden, report: reportView.report }
  try {
    reportView.report = report
    state.valuesHidden = true
    assert.equal(printReport(view), false)
    reportView.report = null
    state.valuesHidden = false
    assert.equal(printReport(view), false)
    reportView.report = report
    assert.equal(printReport(view), true)
    assert.deepEqual(calls, ['print'])
    // With a document: the print layout and the A4 page style exist only during that print.
    const listeners = {}
    const head = { nodes: [], append(node) { this.nodes.push(node); node.remove = () => { this.nodes = this.nodes.filter(item => item !== node) } } }
    const root = { dataset: {} }
    const seen = []
    const browser = {
      onafterprint: null,
      document: { documentElement: root, head, createElement: () => ({ dataset: {}, textContent: '' }) },
      addEventListener: (name, listener) => { listeners[name] = listener },
      removeEventListener: name => { delete listeners[name] },
      print: () => seen.push({ printing: 'reportPrinting' in root.dataset, page: head.nodes[0]?.textContent })
    }
    assert.equal(printReport(browser), true)
    assert.equal(seen[0].printing, true)
    assert.match(seen[0].page, /@page \{ size: A4;[\s\S]*data-base outubro de 2026/)
    listeners.afterprint()
    assert.equal('reportPrinting' in root.dataset, false)
    assert.equal(head.nodes.length, 0)
  } finally {
    state.valuesHidden = previous.hidden
    reportView.report = previous.report
  }
})

test('Panorama: 8 abas, Pulso em 2º, capítulos contíguos e links para ajustar fora da impressão', () => {
  delete pageTabState.panorama
  const tabs = [...html.matchAll(/data-page-tab="panorama:(\w+)"[^>]*>([^<]+)</g)].map(match => [match[1], match[2]])
  assert.deepEqual(tabs, [['resumo', 'Resumo'], ['pulso', 'Pulso'], ['gastos', 'Fluxo e gastos'], ['patrimonio', 'Patrimônio'], ['carteira', 'Carteira'], ['reserva', 'Reserva, dívidas e câmbio'], ['aposentadoria', 'Aposentadoria'], ['premissas', 'Verificação e premissas']])
  const panels = Object.fromEntries([...html.matchAll(/data-page-tab-panel="panorama:(\w+)"[^>]*>([\s\S]*?)(?=<div class="page-tab-panel"|<\/article>)/g)].map(match => [match[1], match[2]]))
  const chaptersOf = key => [...panels[key].matchAll(/data-report-chapter="(\w+)"/g)].map(match => match[1])
  assert.deepEqual(chaptersOf('resumo'), ['summary'])
  assert.match(panels.resumo, /data-report-cover/)
  // The Pulso is a screen-only block, not a numbered chapter.
  assert.deepEqual(chaptersOf('pulso'), [])
  assert.match(panels.pulso, /<section class="report-chapter report-chapter--pulse report-screen-only" data-report-pulse/)
  assert.deepEqual(chaptersOf('gastos'), ['cashFlow', 'spending'])
  assert.deepEqual(chaptersOf('patrimonio'), ['balanceSheet', 'wealth'])
  assert.deepEqual(chaptersOf('carteira'), ['portfolioReality', 'portfolio'])
  assert.deepEqual(chaptersOf('reserva'), ['liquidity', 'debts', 'currency'])
  assert.deepEqual(chaptersOf('aposentadoria'), ['retirementMultiple', 'retirement'])
  assert.deepEqual(chaptersOf('premissas'), ['checklist', 'appendix'])
  // Only the first tab is visible; the others are in the page, hidden.
  assert.match(html, /data-page-tab-panel="panorama:resumo" >/)
  assert.equal((html.match(/data-page-tab-panel="panorama:\w+" hidden/g) || []).length, 7)
  for (const tab of panoramaTabs) {
    const nav = panels[tab.key].match(/<nav class="report-adjust report-screen-only"[^>]*data-report-adjust="(\w+)">([\s\S]*?)<\/nav>/)
    assert.equal(nav?.[1], tab.key)
    assert.match(nav[2], /Ajustar em/)
    for (const [, href] of tab.adjust) assert.match(nav[2], new RegExp(`href="${href.replace(/[?]/g, '\\?')}" data-route`))
    assert.equal(/Simular em/.test(nav[2]), tab.simulate.length > 0)
  }
  assert.match(panels.gastos, /href="\/orcamento\?aba=lancamentos" data-route>Lançamentos</)
})

test('Panorama: tela com h1 próprio, sem sumário de capítulos, e a aba pedida na URL', () => {
  const screen = renderReportScreen({ status: 'complete', report })
  assert.equal((screen.match(/<h1/g) || []).length, 1)
  assert.match(screen, /<h1>Panorama financeiro<\/h1>/)
  assert.doesNotMatch(screen, /report-toc|data-report-jump/)
  assert.match(screen, /Salvar relatório em PDF/)
  assert.match(screen, /O PDF traz todas as abas/)
  pageTabState.panorama = 'reserva'
  try {
    const opened = renderReportDocument(report)
    assert.match(opened, /data-page-tab-panel="panorama:reserva" >/)
    assert.match(opened, /aria-selected="true" tabindex="0" data-page-tab="panorama:reserva"/)
    assert.match(opened, /data-page-tab-panel="panorama:resumo" hidden/)
  } finally { delete pageTabState.panorama }
})

test('impressão: só pelo botão; todas as abas saem, sem a barra de abas nem os links de ajuste', () => {
  const css = readFileSync(new URL('../src/styles/report.css', import.meta.url), 'utf8')
  const print = css.slice(css.indexOf('@media print'))
  assert.match(print, /\[data-report-printing\] \.report > \[data-page-tab-panel\]\[hidden\] \{ display: block !important; \}/)
  assert.match(print, /\.report > \.page-tabs, \.report-screen-only/)
  // Ctrl+P is not the PDF: every print rule waits for the button's mark.
  const rules = print.slice(print.indexOf('{') + 1).split('\n').filter(line => line.includes('{') && !line.trim().startsWith('/*'))
  for (const rule of rules) for (const selector of rule.slice(0, rule.indexOf('{')).split(/,(?![^()]*\))/)) assert.match(selector.trim(), /^:root\[data-report-printing\]/, selector)
  // The A4 @page is not in the screen document either.
  assert.doesNotMatch(renderReportDocument(report), /@page|data-report-page-style/)
})

const sectionOf = (markup, key) => markup.match(new RegExp(`<section[^>]*data-report-chapter="${key}"[\\s\\S]*?</section>`))[0]

test('números de capítulo calculados pela chave, nunca fixos', () => {
  assert.equal(chapterNumber(report, 'summary'), 1)
  assert.equal(chapterNumber(report, 'portfolioReality'), 6)
  assert.equal(chapterNumber(report, 'portfolio'), 7)
  assert.equal(chapterNumber(report, 'retirementMultiple'), 11)
  assert.equal(chapterNumber(report, 'retirement'), 12)
  assert.equal(chapterNumber(report, 'appendix'), 14)
  assert.match(sectionOf(html, 'portfolioReality'), /report-chapter__eyebrow">Capítulo 6</)
  assert.match(sectionOf(html, 'retirementMultiple'), /report-chapter__eyebrow">Capítulo 11</)
  assert.match(html, /detalhes no capítulo 14\./)
  assert.match(sectionOf(html, 'appendix'), /estão no capítulo 1, ao lado das ações/)
  assert.match(sectionOf(html, 'portfolioReality'), /Quanto seria preciso na aposentadoria: <strong>capítulo 11<\/strong>/)
  // Another order renumbers every reference.
  const shorter = renderReportDocument({ ...report, chapterOrder: report.chapterOrder.filter(key => key !== 'portfolioReality') })
  assert.match(shorter, /detalhes no capítulo 13\./)
  assert.match(sectionOf(shorter, 'retirementMultiple'), /Capítulo 10</)
  assert.doesNotMatch(shorter, /data-report-chapter="portfolioReality"/)
})

test('Sua carteira de verdade: três perguntas com resposta, tabela, custos e meses de custo de vida', () => {
  const section = sectionOf(html, 'portfolioReality')
  assert.match(section, /<h2 id="report-portfolioReality-title" tabindex="-1">Sua carteira de verdade<\/h2>/)
  const questions = [...section.matchAll(/<h3 class="report-question__title"[^>]*><span class="report-question__number" aria-hidden="true">(\d)<\/span>([^<]+)<\/h3>/g)].map(match => [match[1], match[2]])
  assert.deepEqual(questions, [['1', 'Quanto rende de verdade acima da inflação?'], ['2', 'Quanto custa em taxas e comissões?'], ['3', 'Quantas vezes cabe no seu custo de vida?']])
  assert.equal((section.match(/class="report-answer"/g) || []).length, 3)
  // Without history: only the premise, how to get the realized, link only on screen.
  assert.match(section, /pelo menos 90 dias de intervalo/)
  assert.match(section, /<a class="report-screen-only report-inline-link" href="\/carteira" data-route>/)
  assert.match(section, /<caption>Rendimento real de cada investimento/)
  assert.match(section, /<th scope="col">Moeda e índice<\/th>/)
  assert.match(section, /CHF · IPC suíço<span class="report-muted"> \(estimativa\)<\/span>/, 'sem o snapshot, a inflação é a esperada')
  assert.match(section, /ETF &lt;img src=x/)
  assert.doesNotMatch(section, /<img/)
  assert.match(section, /Antes do imposto de renda/)
  assert.match(section, /report-num--unfavorable">−CHF\s[\d.]+<\/span>/, 'perda de patrimônio pelos custos com sinal e cor')
  assert.match(section, /<h4 class="report-minor-title">O que o app não vê<\/h4>/)
  assert.match(section, /Stempelsteuer/)
  assert.match(section, /Sem custo cadastrado; pode ser zero<\/strong> em 1 investimento/)
  assert.match(section, /report-answer__value">\d+ meses<\/span> \([\d,]+ anos?\) do seu custo de vida de hoje/)
  assert.match(section, /class="report-meter"/)
  assert.doesNotMatch(section, /<details|<h1/)
})

test('Sua carteira de verdade: realizado com cobertura, sinal negativo e custo provavelmente faltando', () => {
  const state = reportFixtureState()
  state.plan.investments = state.plan.investments.map(item => item.id === 'conta-poupanca'
    ? { ...item, balanceHistory: [{ date: '2025-10-31', amount: 20000, flow: 0 }, { date: '2026-10-31', amount: 20600, flow: 0 }] }
    : item.id === 'pilar-3a' ? { ...item, annualFee: 0, balanceHistory: [{ date: '2025-10-31', amount: 38000, flow: 0 }, { date: '2026-10-31', amount: 37620, flow: 0 }] } : item)
  const reality = buildFinancialReport(state, { today, goals: null, indicators: bundledEconomicIndicators })
  const section = sectionOf(renderReportDocument(reality), 'portfolioReality')
  assert.match(section, /<dt>Realizado<\/dt>/)
  assert.match(section, /2 investimentos, [\d,]+% da carteira com histórico/)
  assert.match(section, /<th scope="row">Conta poupança<\/th>[\s\S]*?report-num--favorable">\+2,0%<\/span>[\s\S]*?out\/25 a out\/26/)
  assert.match(section, /<th scope="row">Pilar 3a<\/th>[\s\S]*?report-num--unfavorable">−2,0%<\/span>/)
  assert.match(section, /Provavelmente falta o custo anual<\/strong> em 1 investimento[^<]*: Pilar 3a/)
  assert.match(section, /<th scope="row">Conta poupança<\/th>[\s\S]*?report-num--unfavorable">−1,0 p\.p\.<\/span>/, 'diferença negativa com sinal, cor e uma casa')
})

// Golden case of the slide (H6): cost 30.000, capital 3 mi, 40 → 50 → 85.
function goldenChapter(overrides = {}) {
  const input = { schedule: [{ from: 0, monthly: 30000 }], monthlyCost: 30000, currentCapital: 3000000, monthlyContribution: 0, monthsToRetirement: 120, startAge: 50, targetAge: 85, realRate: 0.04, ...overrides }
  const result = retirementMultiple(input)
  const status = rate => rate > 0.05 ? 'risk' : rate > 0.035 ? 'attention' : 'ok'
  return {
    available: true,
    headline: { template: 'Entre {low}x e {high}x o custo mensal', params: { low: { value: 229, unit: 'count' }, high: { value: 306, unit: 'count' } } },
    basis: 'plan', basisYear: null,
    assumptions: { realRate: 0.04, monthlyRate: result.monthlyRate, monthlyCost: 30000, guaranteedIncome: 0, gap: 30000, currentCapital: 3000000, monthlyContribution: 0, monthsToRetirement: result.monthsToRetirement, retirementAge: result.startAge, currentAge: 40, targetAge: 85, horizonYears: result.horizonMonths / 12, grownCapital: result.grownCapital, planRate: 0, gapSteps: [] },
    scenarios: result.scenarios.map(row => row.available ? { ...row, withdrawalStatus: status(row.withdrawalRate) } : row),
    current: result.current ? { ...result.current, withdrawalStatus: status(result.current.withdrawalRate), officialFirstShortfall: { year: 2051, age: 65 }, officialAvailable: true } : null,
    sensitivity: retirementMultipleSensitivity(input, [0.03, 0.04, 0.05, 0].map((rate, index) => ({ rate, source: index === 3 ? 'plan' : 'fixed' }))),
    withdrawalReference: { ok: 0.035, attention: 0.05 },
    taxOnWithdrawals: true,
    hasGoals: true
  }
}

test('Quantas vezes o custo mensal: três cartões do caso ouro, plano atual, premissas e sensibilidade', () => {
  const golden = { ...report, retirementMultiple: goldenChapter() }
  const section = sectionOf(renderReportDocument(golden), 'retirementMultiple')
  assert.match(section, /<h2 id="report-retirementMultiple-title" tabindex="-1">Quantas vezes o custo mensal você precisa ter<\/h2>/)
  assert.match(section, /report-headline">Entre 229x e 306x o custo mensal/)
  const cards = [...section.matchAll(/<li class="report-scenario report-scenario--(\w+)" data-report-scenario="\w+"><h3 class="report-scenario__name">([^<]+)<\/h3>([\s\S]*?)<\/li>/g)]
  assert.deepEqual(cards.map(match => [match[1], match[2]]), [['onePercent', 'Regra do 1%'], ['freedom', 'Liberdade'], ['legacy', 'Legado']])
  assert.match(section, /<ul class="report-scenarios" aria-label="[^"]+">/)
  const [one, freedom, legacy] = cards.map(match => match[3])
  assert.match(one, /CHF\s3\.000\.000[\s\S]*<strong>100x<\/strong> o custo mensal/)
  assert.match(one, /report-status--risk[^>]*>[\s\S]*?O dinheiro acaba aos 60/)
  assert.match(one, /12,0% <span class="report-status report-status--risk">/)
  assert.match(one, /Você já tem/)
  assert.match(freedom, /CHF\s6\.863\.9\d\d[\s\S]*<strong>229x<\/strong>/)
  assert.match(freedom, /Dura até os 85/)
  assert.match(freedom, /5,2% <span class="report-status report-status--risk">/)
  assert.match(freedom, /CHF\s16\.519 por mês/)
  assert.match(freedom, /report-status--attention report-status--wrap[\s\S]*?Faltam CHF\s/)
  assert.match(legacy, /CHF\s9\.193\.8\d\d[\s\S]*<strong>306x<\/strong>/)
  assert.match(legacy, /Não acaba/)
  assert.match(legacy, /3,9% <span class="report-status report-status--attention">/)
  assert.match(legacy, /CHF\s32\.401 por mês/)
  // Current plan next to the official projection.
  assert.match(section, /Seu plano atual[\s\S]*CHF\s4\.440\.733 <span class="report-current__multiple">148x o custo/)
  assert.match(section, /O dinheiro acaba aos 66/)
  assert.match(section, /Primeira insuficiência em 2051, aos 65/)
  assert.match(section, /a projeção oficial usa a taxa do plano|A projeção oficial usa a taxa do plano/)
  // Assumptions and sensitivity.
  assert.match(section, /0,327% ao mês/)
  assert.match(section, /<dt>Até a aposentadoria<\/dt><dd>120 meses \(10,0 anos\)<\/dd>/)
  assert.match(section, /<th scope="row">0,0%<span class="report-muted">, taxa do plano \(líquida de custos, antes de imposto\)<\/span><\/th><td>420x<\/td>[\s\S]*?sem capital finito/)
  assert.match(section, /<th scope="row">3,0%<\/th><td>262x<\/td><td>[^<]+<\/td><td>406x<\/td>/)
  assert.match(section, /<th scope="row">5,0%<\/th><td>202x<\/td><td>[^<]+<\/td><td>246x<\/td>/)
  // Mandatory notes.
  assert.match(section, /Os 306x do Legado são uma perpetuidade/)
  assert.match(section, /“regra dos 4%” americana/)
  assert.match(section, /acima de 5,0% ao ano estão na faixa de risco/)
  assert.match(section, /href="\/objetivos" data-route/)
  assert.match(section, /objetivos pontuais ficam fora deste capital: os seus objetivos/)
  assert.match(section, /imposto nos resgates/)
  assert.match(section, /não recomendação/)
  assert.doesNotMatch(textOf(section), /NaN|undefined|\{[a-zA-Z]+\}/)
})

test('Quantas vezes o custo mensal: valores ocultos mascaram só o dinheiro', () => {
  const golden = { ...report, retirementMultiple: goldenChapter() }
  const masked = withMaskedMoney(true, () => renderReportDocument(golden))
  const section = textOf(sectionOf(masked, 'retirementMultiple'))
  assert.match(section, /CHF •••••/)
  assert.doesNotMatch(section, /CHF\s?[−+]?\d/)
  for (const visible of ['100x', '229x', '306x', '148x', '12,0%', '5,2%', '3,9%', 'aos 60', 'aos 66', 'Dura até os 85', '0,327% ao mês', '120 meses', '420x']) assert.ok(section.includes(visible), visible)
  const reality = textOf(sectionOf(masked, 'portfolioReality'))
  assert.doesNotMatch(reality, /CHF\s?[−+]?\d/)
  assert.match(reality, /\d+ meses\s+\([\d,]+ anos?\)/)
  assert.match(reality, /\d+% da carteira|0,36%/)
})

test('Quantas vezes o custo mensal: cenário indisponível mostra o motivo; já aposentado não tem aporte', () => {
  const noAges = sectionOf(renderReportDocument({ ...report, retirementMultiple: goldenChapter({ monthsToRetirement: null, startAge: null }) }), 'retirementMultiple')
  assert.match(noAges, /report-scenario--freedom report-scenario--unavailable[\s\S]*?Informe a idade atual e a de aposentadoria em Meu plano/)
  assert.match(noAges, /Informe as idades para saber quando acaba/)
  assert.match(noAges, /Informe a idade atual e a de aposentadoria em Meu plano para comparar/)
  const late = sectionOf(renderReportDocument({ ...report, retirementMultiple: goldenChapter({ startAge: 86 }) }), 'retirementMultiple')
  assert.match(late, /depois da idade-alvo/)
  const retired = sectionOf(renderReportDocument({ ...report, retirementMultiple: goldenChapter({ monthsToRetirement: 0 }) }), 'retirementMultiple')
  assert.match(retired, /Não se aplica: já aposentado/)
  const zeroRate = sectionOf(renderReportDocument({ ...report, retirementMultiple: goldenChapter({ realRate: 0 }) }), 'retirementMultiple')
  assert.match(zeroRate, /report-scenario--legacy report-scenario--unavailable[\s\S]*?Sem capital finito com retorno real de 0% ou menos/)
})

test('ponte do saldo: o título diz a diferença e a última linha soma os desvios', () => {
  const section = html.slice(html.indexOf('data-report-chapter="cashFlow"'), html.indexOf('data-report-chapter="spending"'))
  assert.match(section, /Saldo realizado de CHF\s18\.319: CHF\s6\.510 abaixo dos CHF\s24\.829 planejados até out\/26/)
  assert.match(section, /Diferença no saldo[\s\S]*?Realizado menos planejado[\s\S]*?−CHF\s6\.510/)
  assert.doesNotMatch(section.slice(0, section.indexOf('<div class="sr-only">')), /Saldo depois/)
})

test('Sua carteira de verdade: cada investimento diz por que não tem realizado, e a carteira inteira mede pela soma', () => {
  const state = reportFixtureState()
  // Only one balance each: no investment alone has a realized return, the sum does.
  state.plan.investments = state.plan.investments.map((item, index) => ({ ...item, balanceAsOf: index ? '2026-10-31' : '2025-10-31', balanceHistory: [{ date: index ? '2026-10-31' : '2025-10-31', amount: item.nativeAmount ?? item.amount, flow: 0 }] }))
  const first = state.plan.investments[0]
  state.plan.investments[0] = { ...first, balanceAsOf: '2026-10-31', balanceHistory: [...first.balanceHistory, { date: '2026-10-31', amount: Math.round((first.nativeAmount ?? first.amount) * 1.05 * 100) / 100, flow: 0 }] }
  state.plan.investments[0].amount = state.plan.investments[0].balanceHistory.at(-1).amount
  if (first.nativeAmount !== undefined) state.plan.investments[0].nativeAmount = state.plan.investments[0].amount
  const report = buildFinancialReport(state, { today, goals: null, indicators: bundledEconomicIndicators })
  const section = sectionOf(renderReportDocument(report), 'portfolioReality')
  assert.doesNotMatch(section, /Sem histórico/)
  assert.match(section, /1 saldo, de 31\/10\/2026: falta outro/)
  assert.match(section, /<dt>Carteira inteira, realizado<\/dt>/)
  assert.match(section, /Soma dos saldos, de out\/25 a out\/26/)
  assert.match(section, /Carteira inteira: soma dos saldos de todos os investimentos e contas/)
})
