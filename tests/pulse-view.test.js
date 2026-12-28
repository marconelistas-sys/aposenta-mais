import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFinancialReport } from '../src/domain/financial-report.js'
import { buildPulseIndex, pulseArticleReferences, pulseDefaults } from '../src/domain/pulse-index.js'
import { chapterNumber, panoramaTabs, pulseReferencesHref, renderReportDocument } from '../src/features/report/report-view.js'
import { withMaskedMoney } from '../src/features/report/report-text.js'
import { pageTabState } from '../src/shared/page-tabs.js'
import { parsePulseReferenceInput, pulseReferenceInputValue, readPulseReferences, renderPulseReferencesForm } from '../src/features/plan/pulse-references.js'
import { riskRevision } from '../src/features/plan/risk.js'
import { reportRevision } from '../src/features/report/report.js'
import { renderPlan } from '../src/features/plan/plan.js'
import { openReviewTarget } from '../src/app/review-navigation.js'
import { state } from '../src/app/state.js'
import { reportFixtureState, reportFixtureToday as today } from './fixtures/report-state.js'

// Article case (spec H1), as in tests/pulse-index.test.js: article references (5%).
const golden = {
  references: pulseArticleReferences,
  savings: { ratio: 0.2, basis: 'actual', income: 120000, consumption: 96000, savings: 24000, months: ['2026-01', '2026-02', '2026-03'] },
  credit: { ratio: 0.094, monthly: 940, income: 10000, plannedExpenses: 8000, month: '2026-10' },
  liquidity: { ratio: 500000 / 48000, hasPortfolio: true, monthlyExpenses: 48000, available: 500000, unknown: 0, total: 2000000, staleBalances: 0 },
  passiveIncome: { hasPortfolio: true, capital: 2000000, monthlyExpenses: 48000 },
  solvency: { available: true, ratio: 15200000 / 12000000, fundedRatio: 1.2, discountRate: 0.03, horizon: { startYear: 2026, endYear: 2060 }, assets: { financial: 2000000, nonFinancial: 1200000, income: 12000000, pension: 0, total: 15200000 }, liabilities: { living: 11000000, goals: 1000000, goalsByPriority: { essential: 1000000, important: 0, aspirational: 0 }, legacy: 0, total: 12000000 }, realEstate: { total: 1200000, excluded: 0, filterOn: true }, debtBalance: 35000, pendingIssues: 0 },
  targetAge: 90
}
const base = buildFinancialReport(reportFixtureState(), { today })
const withPulse = pulse => ({ ...base, pulse })
const sectionOf = markup => markup.match(/<section[^>]*data-report-pulse[\s\S]*?<\/section>/)?.[0] || ''
const textOf = markup => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const render = (pulse, hidden = false) => {
  pageTabState.panorama = 'pulso'
  try { return sectionOf(withMaskedMoney(hidden, () => renderReportDocument(withPulse(pulse)))) } finally { delete pageTabState.panorama }
}
// The chart is aria-hidden; its accessible equivalent is the sr-only table.
const visualOf = section => section.match(/<div class="report-rowchart report-rowchart--pulse" aria-hidden="true">[\s\S]*?<\/ol><\/div>/)?.[0] || ''
const srTableOf = section => section.match(/<div class="sr-only"><table>[\s\S]*?<\/table><\/div>/)?.[0] || ''

test('aba Pulso: 2ª posição, ?aba=pulso, links de ajuste e nada de capítulo numerado', () => {
  assert.deepEqual(panoramaTabs.map(tab => tab.key), ['resumo', 'pulso', 'gastos', 'patrimonio', 'carteira', 'reserva', 'aposentadoria', 'premissas'])
  const tab = panoramaTabs[1]
  assert.equal(tab.label, 'Pulso')
  assert.deepEqual(tab.adjust.map(([label]) => label), ['Orçamento', 'Calendário e dívidas', 'Carteira', 'Patrimônio', 'Objetivos e confiança', 'Meu plano (referências do Pulso)'])
  assert.deepEqual(tab.simulate, [['Viabilidade do plano', '/viabilidade']])
  pageTabState.panorama = 'pulso'
  try {
    const html = renderReportDocument(base)
    assert.match(html, /aria-selected="true" tabindex="0" data-page-tab="panorama:pulso"/)
    assert.match(html, /data-page-tab-panel="panorama:pulso" >/)
    // Screen only: never in the PDF, and the numbered chapters stay as they were.
    assert.match(html, /class="report-chapter report-chapter--pulse report-screen-only" data-report-pulse/)
    assert.doesNotMatch(html, /data-report-chapter="pulse"/)
    assert.doesNotMatch(html, /<details/)
    assert.equal(chapterNumber(base, 'appendix'), 14)
    assert.match(html, /detalhes no capítulo 14\./)
  } finally { delete pageTabState.panorama }
})

test('Pulso do artigo: mais fraco no topo, 5 barras de 0 a 20 com 1 casa, total por último em "74,3 de 100"', () => {
  const section = render(buildPulseIndex(golden))
  const text = textOf(section)
  // Reading order: weakest sentence, chart, total, references, balance sheet.
  const at = needle => { const index = section.indexOf(needle); assert.ok(index > 0, needle); return index }
  assert.ok(at('data-pulse-weakest') < at('report-rowchart--pulse'))
  assert.ok(at('report-rowchart--pulse') < at('data-pulse-total'))
  assert.ok(at('data-pulse-total') < at('data-pulse-references='))
  assert.ok(at('data-pulse-references=') < at('data-pulse-balance'))
  assert.doesNotMatch(section, /data-pulse-alert/, 'sem alerta com S ≥ 1')
  assert.match(text, /O componente mais fraco é Origem da renda, com 3,5 de 20\. Um total alto não compensa um componente fraco\./)
  // Five rows, P-U-L-S-O, same 0–20 scale, points with one decimal.
  const visual = visualOf(section)
  const rows = [...visual.matchAll(/<li class="report-rowchart__row[^"]*">([\s\S]*?)<\/li>/g)].map(match => match[1])
  assert.equal(rows.length, 5)
  assert.deepEqual(rows.map(row => row.match(/report-pulse-letter">(\w)</)[1]), ['P', 'U', 'L', 'S', 'O'])
  assert.deepEqual(rows.map(row => row.match(/report-rowchart__value[^>]*>([^<]+)</)[1]), ['16,0', '15,3', '20,0', '19,5', '3,5'])
  assert.deepEqual(rows.map(row => row.match(/width:([\d.]+)%/)[1]), ['80', '76.5', '100', '97.5', '17.5'])
  assert.match(visual, /<span>0<\/span><span>10<\/span><span>20 pontos<\/span>/)
  // Raw value as a proportion (never money) and the reference of each row.
  assert.match(rows[0], /20% da renda · referência 25% · 3 meses realizados/)
  assert.match(rows[1], /9,4% da renda do mês · zera em 40%/)
  assert.match(rows[2], /10,4 meses · referência 6 meses/)
  assert.match(rows[3], /relação 1,27 · referência 1,30/)
  assert.match(rows[4], /17,4% das despesas · 20 pontos em 100%, com renda de 5% real ao ano/)
  assert.doesNotMatch(visual, /CHF|CHF/)
  // Weakest and weak marks in words, only on O (3,5 < 8).
  assert.match(rows[4], /Mais fraco[\s\S]*Componente fraco/)
  assert.match(rows[4], /report-bar--warning/)
  for (const row of rows.slice(0, 4)) { assert.doesNotMatch(row, /Mais fraco|Componente fraco/); assert.match(row, /report-bar--brand/) }
  // Accessible equivalent: a table with the same content; the chart is hidden.
  const table = srTableOf(section)
  assert.match(table, /<caption>Índice Pulso: valor medido, referência, pontos e leitura de cada indicador<\/caption>/)
  assert.match(table, /<th scope="row">Origem da renda<\/th><td>17,4% das despesas<\/td><td>20 pontos em 100%, com renda de 5% real ao ano<\/td><td>3,5 de 20<\/td><td>Mais fraco, Componente fraco<\/td>/)
  assert.doesNotMatch(visual, /<a /, 'nenhum link dentro do gráfico escondido do leitor de tela')
  // Total last, text size, no band word nor status colour.
  const total = section.match(/<div class="report-pulse-total" data-pulse-total>[\s\S]*?<\/div>/)[0]
  assert.match(total, /<strong>Pulso 74,3 de 100<\/strong>/)
  assert.match(total, /A composição diz mais que o total/)
  assert.doesNotMatch(total, /report-status|report-num--|bom|ruim|saudável/i)
  // The article yield (5%) differs from the default (4%, D3): adjusted, with the default next to it.
  assert.match(text, /Referências ajustadas por você: poupança 25%, uso do crédito zera em 40%, reserva de 6 meses, solvência 1,30 e renda da carteira de 5% real ao ano \(padrão: 4% real ao ano\)\./)
  assert.match(section, new RegExp(`href="${pulseReferencesHref}" data-route>Ajustar em Meu plano`))
  // Extended balance sheet: A–D, E–G, rate, years, debt outside the ratio, limitations.
  assert.match(text, /taxa real do plano, 3,0% ao ano\. De 2026 a 2060/)
  assert.match(text, /A\. Carteira hoje, com previdência acumulada CHF\s?2\.000\.000/)
  assert.match(text, /Total dos ativos CHF\s?15\.200\.000/)
  assert.match(text, /Total dos passivos CHF\s?12\.000\.000/)
  assert.match(text, /= 1,27/)
  assert.match(text, /Saldo devedor de CHF\s?35\.000 no fim do ano: fica fora da relação/)
  assert.match(text, /Limitações deste balanço/)
  assert.doesNotMatch(text, /\{[a-zA-Z]+\}|NaN|undefined|Infinity/)
})

test('Pulso sem dados de liquidez: trilha tracejada, "—", selo e link para cadastrar; total "de 80 possíveis"', () => {
  const pulse = buildPulseIndex({ ...golden, liquidity: { hasPortfolio: false } })
  const section = render(pulse)
  const rows = [...visualOf(section).matchAll(/<li class="report-rowchart__row[^"]*">([\s\S]*?)<\/li>/g)].map(match => match[0])
  const liquidity = rows[2]
  assert.match(liquidity, /report-rowchart__row--unavailable/)
  assert.match(liquidity, /report-pulse-track--empty/)
  assert.doesNotMatch(liquidity, /report-bar /)
  assert.match(liquidity, /report-rowchart__value[^>]*>—<span class="report-rowchart__note">sem dados/)
  assert.match(liquidity, /report-status--unavailable[\s\S]*Sem dados/)
  // The link lives outside the hidden chart, with the indicator in its name.
  assert.match(section, /<strong>Liquidez, sem dados\.<\/strong> Carteira não detalhada\.[^<]*<a href="\/carteira" data-route>Cadastrar em Carteira<span class="sr-only">: Liquidez<\/span><\/a>/)
  const total = section.match(/data-pulse-total>[\s\S]*?<\/div>/)[0]
  assert.match(total, /<strong>54,3 de 80 pontos possíveis<\/strong>/)
  assert.doesNotMatch(total, /de 100/)
  assert.match(textOf(total), /1 indicador\(es\) sem dados ficam fora da conta\./)
})

test('Pulso com solvência abaixo de 1: alerta como nota acima de tudo, qualquer que seja o total', () => {
  const solvency = { ...golden.solvency, ratio: 0.95 }
  const section = render(buildPulseIndex({ ...golden, solvency }))
  const alert = section.match(/<div class="report-callout report-callout--risk" role="note" data-pulse-alert>[\s\S]*?<\/div>/)?.[0]
  assert.ok(alert)
  assert.match(textOf(alert), /Alerta de solvência Solvência abaixo de 1: os recursos atuais e futuros projetados não cobrem os compromissos assumidos\./)
  assert.ok(section.indexOf('data-pulse-alert') < section.indexOf('data-pulse-weakest'))
  assert.ok(section.indexOf('data-pulse-alert') < section.indexOf('data-pulse-total'))
})

test('Pulso com valores ocultos: pontos, razões e meses aparecem; só o dinheiro é mascarado', () => {
  const section = render(buildPulseIndex(golden), true)
  const text = textOf(section)
  assert.match(text, /Pulso 74,3 de 100/)
  assert.match(text, /10,4 meses/)
  assert.match(text, /relação 1,27/)
  assert.match(text, /CHF •••••/)
  assert.doesNotMatch(text, /CHF\s?[−+]?\d/)
})

test('Pulso com referências ajustadas: a linha diz "ajustadas por você" e mostra o valor padrão', () => {
  const pulse = buildPulseIndex({ ...golden, references: { savingsTarget: 0.15 } })
  const section = render(pulse)
  assert.match(section, /data-pulse-references="adjusted"/)
  assert.match(textOf(section), /Referências ajustadas por você: poupança 15% \(padrão: 25%\), uso do crédito zera em 40%/)
  const defaults = render(buildPulseIndex({ ...golden, references: undefined }))
  assert.match(defaults, /data-pulse-references="default"/)
  assert.match(textOf(defaults), /Referências padrão, ilustrativas: poupança 25%, uso do crédito zera em 40%, reserva de 6 meses, solvência 1,30 e renda da carteira de 4% real ao ano\./)
  assert.match(textOf(defaults), /Pulso 73,6 de 100/)
  assert.match(visualOf(section), /20% da renda · referência 15%/)
})

test('Pulso indisponível no modelo: estado vazio, sem quebrar o Panorama', () => {
  const section = render(null)
  assert.match(section, /report-empty/)
  assert.match(textOf(section), /Não foi possível calcular o Índice Pulso/)
})

test('Meu plano: campos das referências do Pulso em %, meses e relação, com limites e padrões', () => {
  const previous = state.plan.pulseReferences
  try {
    delete state.plan.pulseReferences
    const html = renderPulseReferencesForm()
    assert.match(html, /<details class="disclosure pulse-references" id="referencias-pulso" data-pulse-references-details >/)
    assert.match(html, /<summary>Referências do Índice Pulso<\/summary>/)
    for (const [key, value] of [['savingsTarget', '25'], ['debtZeroAt', '40'], ['reserveMonths', '6'], ['solvencyTarget', '1,3'], ['passiveYield', '4']]) {
      assert.match(html, new RegExp(`<label class="form-field__label" for="pulse-ref-${key}">`))
      assert.match(html, new RegExp(`<input id="pulse-ref-${key}" name="${key}" type="text" inputmode="decimal"[^>]*value="${value}" aria-describedby="pulse-ref-${key}-hint pulse-ref-${key}-error" aria-invalid="false" required />`))
      assert.match(html, new RegExp(`id="pulse-ref-${key}-error" class="form-field__error" data-pulse-reference-error="${key}" hidden`))
    }
    assert.match(html, /De 5% a 60%\. Padrão: 25%\./)
    assert.match(html, /De 1 a 24 meses\. Padrão: 6 meses\./)
    assert.match(html, /De 1 a 2\. Padrão: 1,3\./)
    assert.match(html, /De 2% a 8%\. Padrão: 4%\. Origem da renda: renda que a carteira poderia gerar sem ser consumida\. O artigo usa 5%; o Planejador Financeiro usa 4%, a mesma taxa do Legado no capítulo 11\./)
    assert.match(html, /Em uso: referências padrão\./)
    assert.match(html, /<button class="button button--primary" type="submit">Salvar referências<\/button>/)
    assert.match(html, /data-pulse-references-reset>Restaurar referências padrão<\/button>/)
    state.plan.pulseReferences = { savingsTarget: 0.15 }
    const adjusted = renderPulseReferencesForm()
    assert.match(adjusted, /value="15"/)
    assert.match(adjusted, /Em uso: referências ajustadas por você \(meta de poupança\)\./)
    assert.match(renderPlan(), /id="referencias-pulso"/)
  } finally {
    if (previous) state.plan.pulseReferences = previous
    else delete state.plan.pulseReferences
  }
})

test('Meu plano: leitura dos campos com vírgula, mensagens por campo e nada gravado com erro', () => {
  assert.equal(parsePulseReferenceInput('12,5'), 12.5)
  assert.equal(parsePulseReferenceInput(' 1.3 '), 1.3)
  assert.equal(parsePulseReferenceInput('25%'), 25)
  assert.ok(Number.isNaN(parsePulseReferenceInput('')))
  assert.ok(Number.isNaN(parsePulseReferenceInput('1e3')))
  assert.ok(Number.isNaN(parsePulseReferenceInput('-5')))
  assert.equal(pulseReferenceInputValue('savingsTarget', 0.155), '15,5')
  const ok = readPulseReferences({ savingsTarget: '15', debtZeroAt: '40', reserveMonths: '6', solvencyTarget: '1,3', passiveYield: '5' })
  assert.deepEqual(ok, { references: { savingsTarget: 0.15, debtZeroAt: 0.4, reserveMonths: 6, solvencyTarget: 1.3, passiveYield: 0.05 } })
  const limits = readPulseReferences({ savingsTarget: '60', debtZeroAt: '20', reserveMonths: '24', solvencyTarget: '2', passiveYield: '8' })
  assert.ok(limits.references, 'os limites são inclusivos')
  const wrong = readPulseReferences({ savingsTarget: '70', debtZeroAt: '', reserveMonths: '6', solvencyTarget: '0,9', passiveYield: 'abc' })
  assert.equal(wrong.references, undefined)
  assert.deepEqual(Object.keys(wrong.errors).sort(), ['debtZeroAt', 'passiveYield', 'savingsTarget', 'solvencyTarget'])
  assert.equal(wrong.errors.savingsTarget, 'Fora dos limites. Use um valor de 5% a 60%.')
  assert.equal(wrong.errors.solvencyTarget, 'Fora dos limites. Use um valor de 1 a 2.')
  assert.equal(wrong.errors.debtZeroAt, 'Informe um número. De 20% a 60%.')
  assert.equal(wrong.errors.passiveYield, 'Informe um número. De 2% a 8%.')
})

test('referências do Pulso mudam o Panorama, não a revisão da projeção (sem novo Monte Carlo)', () => {
  const previous = state.plan.pulseReferences
  try {
    delete state.plan.pulseReferences
    const risk = riskRevision()
    const report = reportRevision(today)
    state.plan.pulseReferences = { ...pulseDefaults, savingsTarget: 0.15 }
    assert.equal(riskRevision(), risk)
    assert.notEqual(reportRevision(today), report)
  } finally {
    if (previous) state.plan.pulseReferences = previous
    else delete state.plan.pulseReferences
  }
})

test('link "Ajustar em Meu plano" abre o bloco das referências e foca o resumo', () => {
  let focused = null
  const summary = { focus: () => { focused = summary }, scrollIntoView: () => {}, parentElement: null, closest: () => null }
  const details = { open: false, querySelector: selector => selector === 'summary' ? summary : null }
  summary.parentElement = details
  const root = { querySelector: selector => selector === '#referencias-pulso' ? details : null, querySelectorAll: () => [] }
  details.parentElement = root
  assert.equal(openReviewTarget(root, `http://localhost${pulseReferencesHref}`), true)
  assert.equal(details.open, true)
  assert.equal(focused, summary)
})

test('Pulso de aposentado: P "Não se aplica", sem barra e sem zero; total "de 80"', () => {
  const section = render(buildPulseIndex({ ...golden, retired: true }))
  const rows = [...visualOf(section).matchAll(/<li class="report-rowchart__row[^"]*">([\s\S]*?)<\/li>/g)].map(match => match[0])
  const savings = rows[0]
  assert.match(savings, /report-rowchart__row--not-applicable/)
  assert.doesNotMatch(savings, /report-bar |report-pulse-track/)
  assert.match(savings, /report-rowchart__value[^>]*>—<span class="report-rowchart__note">não se aplica/)
  assert.match(savings, /report-status--info[\s\S]*Não se aplica/)
  assert.doesNotMatch(savings, /0,0|Sem dados/)
  assert.match(srTableOf(section), /<th scope="row">Poupança<\/th><td>Não se aplica na aposentadoria<\/td><td>[^<]*<\/td><td>Não se aplica<\/td>/)
  assert.doesNotMatch(section, /Poupança, sem dados/)
  assert.match(section.match(/data-pulse-total>[\s\S]*?<\/div>/)[0], /<strong>Pulso 58,3 de 80<\/strong>/)
})
