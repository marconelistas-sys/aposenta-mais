import test from 'node:test'
import assert from 'node:assert/strict'
import { createExportableState } from '../src/app/state-storage.js'
import { state, resetState, setPulseReferences } from '../src/app/state.js'
import { buildFinancialReport } from '../src/domain/financial-report.js'
import { analyzeGoals, goalsBalanceInputs, goalsBalanceSheet } from '../src/domain/goals-planning.js'
import { finappViability } from '../src/domain/finapp-viability.js'
import { buildPulseIndex, pulseArticleReferences, pulseDefaults, pulseHouseholdRetirement, pulseIndicatorIds, pulsePoints, pulseReferenceLimits, pulseSolvency, resolvePulseReferences, roundPoints, sanitizePulseReferences, scorePulse, validatePulseReferences } from '../src/domain/pulse-index.js'
import { formatReportText } from '../src/features/report/report-text.js'
import { categoryById } from '../src/data/cash-flow-categories.js'

const today = new Date('2026-11-03T12:00:00Z')
const close = (actual, expected, tolerance = 1e-9, message) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message ?? ''} ${actual} ≠ ${expected}`)
const type = categoryId => categoryById(categoryId).type
const planned = (id, categoryId, amount, extra = {}) => ({ id, description: id, type: type(categoryId), categoryId, amount, currency: 'BRL', frequency: 'monthly', startDate: '2026-01-01', recordKind: 'planned', ...extra })
const investment = (id, amount, extra = {}) => ({ id, name: id, amount, liquidity: 'available', assetClass: 'fixed-income', balanceAsOf: '2026-10-31', ...extra })
const property = (extra = {}) => ({ id: 'casa', name: 'Casa', currency: 'BRL', amount: 800000, startYear: 2020, endYear: 2100, everyYears: 1, realGrowth: 0, category: 'real-estate', ...extra })

function fixture({ items = [], investments = [], commitments = [], plan = {}, cashFlow = {} } = {}) {
  return createExportableState({
    currency: 'BRL', isDemo: false,
    plan: { currentAge: 40, retirementAge: 65, targetAge: 90, currentAssets: 0, monthlyContribution: 0, annualRealReturn: 0.03, annualInflation: 0.03, horizonReferenceMonth: '2026-11', retirementMonth: '2051-11', investments, riskSettings: { simulations: 50 }, finappMethod: { openingConfirmed: true, pensionMode: 'external' }, ...plan },
    cashFlow: { referenceMonth: '2026-10', retirementMonth: '2051-11', items, commitments, ...cashFlow }
  })
}
const baseItems = [planned('salario', 'salary', 10000, { endDate: '2051-10-31' }), planned('beneficio', 'pension', 4000, { startDate: '2051-11-01' }), planned('moradia', 'housing', 5000), planned('lazer', 'leisure', 2000)]

// Article case (H1): the five inputs of the column, with the article references (5%).
const golden = {
  references: pulseArticleReferences,
  savings: { ratio: 0.2, basis: 'actual', income: 120000, consumption: 96000, savings: 24000, months: ['2026-01'] },
  credit: { ratio: 0.094, monthly: 940, income: 10000, plannedExpenses: 8000, month: '2026-10' },
  liquidity: { ratio: 500000 / 48000, hasPortfolio: true, monthlyExpenses: 48000, available: 500000, unknown: 0, total: 2000000, staleBalances: 0 },
  passiveIncome: { hasPortfolio: true, capital: 2000000, monthlyExpenses: 48000 },
  solvency: { available: true, ratio: 15200000 / 12000000, fundedRatio: 1.2, discountRate: 0.03, horizon: { startYear: 2026, endYear: 2060 }, assets: { financial: 2000000, nonFinancial: 1200000, income: 12000000, pension: 0 }, liabilities: { living: 11000000, goals: 1000000, goalsByPriority: { essential: 1000000, important: 0, aspirational: 0 }, legacy: 0, total: 12000000 }, realEstate: { total: 1200000, excluded: 0, filterOn: true }, debtBalance: 0, pendingIssues: 0 },
  targetAge: 90
}

test('golden do artigo: 16; 15,3; 20; 19,5; 3,5 e total 74,3, com Origem da renda como mais fraco', () => {
  const pulse = buildPulseIndex(golden)
  const shown = pulseIndicatorIds.map(id => roundPoints(pulse.components[id].points))
  assert.deepEqual(shown, [16, 15.3, 20, 19.5, 3.5])
  assert.equal(pulse.total.rounded, 74.3)
  assert.equal(roundPoints(shown.reduce((sum, value) => sum + value, 0)), 74.3, 'a soma dos pontos exibidos também dá 74,3')
  close(pulse.total.points, 74.2594, 1e-4, 'total guardado sem arredondar')
  assert.equal(pulse.total.possible, 100)
  assert.equal(pulse.total.complete, true)
  assert.deepEqual(pulse.weakest.ids, ['passiveIncome'])
  assert.equal(roundPoints(pulse.weakest.points), 3.5)
  // Intermediate numbers of the column.
  assert.equal(Math.round(pulse.components.liquidity.ratio * 10) / 10, 10.4)
  assert.equal(Math.round(pulse.components.solvency.ratio * 100) / 100, 1.27)
  assert.equal(pulse.components.passiveIncome.details.monthlyIncome, 8333.33)
  assert.equal(Math.round(pulse.components.passiveIncome.ratio * 1000) / 1000, 0.174)
  assert.equal(pulse.solvencyAlert.active, false)
  assert.deepEqual(pulse.adjustedReferenceKeys, ['passiveYield'], 'o artigo usa 5%; o padrão do app é 4%')
  assert.deepEqual(pulse.order, [...pulseIndicatorIds])
  assert.ok(pulseIndicatorIds.every(id => pulse.components[id].status === 'available'))
  // Same result from the pure scoring function.
  const score = scorePulse({ savings: 0.2, credit: 0.094, liquidity: 500000 / 48000, solvency: 15.2 / 12, passiveIncome: 2000000 * 0.05 / 12 / 48000 }, pulseArticleReferences)
  assert.equal(score.total.rounded, 74.3)
  // Interface text: one decimal for points, two for the ratio.
  assert.equal(formatReportText(pulse.total.sentence).startsWith('Pulso 74,3 de 100.'), true)
  assert.match(formatReportText(pulse.components.solvency.sentence), /A relação é 1,27; a referência é 1,30\./)
  assert.match(formatReportText(pulse.weakest.sentence), /O componente mais fraco é Origem da renda, com 3,5 de 20\./)
})

test('pontos ficam em [0, 20]: poupança negativa = 0, razão acima da referência = 20, parcelas de 40% ou mais = 0', () => {
  assert.equal(pulsePoints('savings', -0.3), 0)
  assert.equal(pulsePoints('savings', 0.6), 20)
  assert.equal(pulsePoints('credit', 0), 20)
  assert.equal(pulsePoints('credit', 0.4), 0)
  assert.equal(pulsePoints('credit', 0.55), 0)
  assert.equal(pulsePoints('credit', Infinity), 0)
  assert.equal(pulsePoints('liquidity', 30), 20)
  assert.equal(pulsePoints('solvency', 0), 0)
  assert.equal(pulsePoints('solvency', 3), 20)
  assert.equal(pulsePoints('passiveIncome', 2.5), 20)
  assert.equal(pulsePoints('passiveIncome', null), null)
  assert.equal(pulsePoints('liquidity', Number.NaN), null)
  assert.throws(() => pulsePoints('outro', 1), RangeError)
  // Adjusted references move the scale.
  assert.equal(pulsePoints('savings', 0.15, { savingsTarget: 0.15 }), 20)
  assert.equal(pulsePoints('credit', 0.1, { debtZeroAt: 0.2 }), 10)
  const negative = buildPulseIndex({ ...golden, savings: { ...golden.savings, ratio: -0.1 } })
  assert.equal(negative.components.savings.points, 0)
  assert.equal(negative.components.savings.ratio, -0.1)
  assert.equal(negative.components.savings.sentence.params.rate.signed, true)
})

test('sem dados: indicador unavailable com pontos null; total soma os disponíveis e informa o possível', () => {
  const pulse = buildPulseIndex({ ...golden, liquidity: { ...golden.liquidity, monthlyExpenses: 0, ratio: null }, passiveIncome: { ...golden.passiveIncome, monthlyExpenses: 0 } })
  for (const id of ['liquidity', 'passiveIncome']) {
    assert.equal(pulse.components[id].status, 'unavailable', id)
    assert.equal(pulse.components[id].points, null, id)
    assert.equal(pulse.components[id].reason, 'no-expenses', id)
    assert.equal(typeof pulse.components[id].sentence.template, 'string')
  }
  assert.equal(pulse.total.available, 3)
  assert.equal(pulse.total.possible, 60)
  assert.equal(pulse.total.complete, false)
  close(pulse.total.points, 16 + 15.3 + 20 * (15.2 / 12) / 1.3, 1e-9)
  assert.match(formatReportText(pulse.total.sentence), /^50,8 de 60 pontos possíveis\. 2 indicador\(es\) sem dados/)
  // Weakest only among indicators with data.
  assert.deepEqual(pulse.weakest.ids, ['credit'])
  const noPortfolio = buildPulseIndex({ ...golden, liquidity: { ...golden.liquidity, hasPortfolio: false }, passiveIncome: { ...golden.passiveIncome, hasPortfolio: false } })
  assert.equal(noPortfolio.components.liquidity.reason, 'no-portfolio')
  assert.equal(noPortfolio.components.passiveIncome.reason, 'no-portfolio')
  assert.equal(noPortfolio.components.liquidity.href, '/carteira')
  const nothing = buildPulseIndex({})
  assert.equal(nothing.total.available, 0)
  assert.equal(nothing.total.points, 0)
  assert.equal(nothing.total.possible, 0)
  assert.deepEqual(nothing.weakest.ids, [])
  assert.equal(nothing.weakest.sentence, null)
  assert.ok(pulseIndicatorIds.every(id => nothing.components[id].points === null))
})

test('sem renda: P sem dados; U = 20 sem parcelas, 0 com parcelas, e sem dados com orçamento vazio', () => {
  const noIncome = { ...golden, savings: { ratio: null }, credit: { ratio: null, monthly: 0, income: 0, plannedExpenses: 3000, month: '2026-10' } }
  let pulse = buildPulseIndex(noIncome)
  assert.equal(pulse.components.savings.status, 'unavailable')
  assert.equal(pulse.components.savings.reason, 'no-income')
  assert.equal(pulse.components.credit.points, 20)
  assert.equal(pulse.components.credit.ratio, null)
  assert.equal(pulse.components.credit.reason, 'no-debt-no-income')
  pulse = buildPulseIndex({ ...noIncome, credit: { ...noIncome.credit, monthly: 900 } })
  assert.equal(pulse.components.credit.status, 'available')
  assert.equal(pulse.components.credit.points, 0)
  assert.equal(pulse.components.credit.reason, 'debt-without-income')
  assert.match(formatReportText(pulse.components.credit.sentence), /há parcelas e nenhuma receita/i)
  pulse = buildPulseIndex({ ...noIncome, credit: { ratio: null, monthly: 0, income: 0, plannedExpenses: 0, month: '2026-10' } })
  assert.equal(pulse.components.credit.status, 'unavailable')
  assert.equal(pulse.components.credit.reason, 'empty-budget')
  // Without debts and with income: 20 points and its own sentence.
  pulse = buildPulseIndex({ ...golden, credit: { ratio: 0, monthly: 0, income: 10000, plannedExpenses: 6000, month: '2026-10' } })
  assert.equal(pulse.components.credit.points, 20)
  assert.equal(formatReportText(pulse.components.credit.sentence), 'Sem parcelas de dívida no mês de referência.')
})

test('empate no mais fraco devolve todos, na ordem P-U-L-S-O', () => {
  const score = scorePulse({ savings: 0.125, credit: 0.2, liquidity: 12, solvency: null, passiveIncome: 0.5 })
  assert.deepEqual(score.weakest.ids, ['savings', 'credit', 'passiveIncome'])
  assert.equal(score.weakest.points, 10)
  const pulse = buildPulseIndex({ ...golden, savings: { ...golden.savings, ratio: 0.125 }, credit: { ...golden.credit, ratio: 0.2 }, passiveIncome: { ...golden.passiveIncome, capital: 48000 * 12 / 0.05 * 0.5 } })
  assert.deepEqual(pulse.weakest.ids, ['savings', 'credit', 'passiveIncome'])
  assert.match(formatReportText(pulse.weakest.sentence), /Os componentes mais fracos são Poupança, Uso do crédito e Origem da renda, com 10,0 de 20 cada\./)
})

test('solvência abaixo de 1 liga o alerta, qualquer que seja o total', () => {
  const ratio = 0.95
  const pulse = buildPulseIndex({ ...golden, solvency: { ...golden.solvency, ratio }, passiveIncome: { ...golden.passiveIncome, capital: 12000000 } })
  assert.equal(pulse.solvencyAlert.active, true)
  assert.match(pulse.solvencyAlert.sentence.template, /^Solvência abaixo de 1/)
  assert.ok(pulse.total.points > 70, 'o total alto não desliga o alerta')
  assert.equal(buildPulseIndex({ ...golden, solvency: { ...golden.solvency, ratio: 1 } }).solvencyAlert.active, false)
  close(pulsePoints('solvency', 1), 15.3846, 1e-4)
  // Unavailable S: no alert, the other four stay.
  const missing = buildPulseIndex({ ...golden, solvency: { available: false, reason: 'projection-unavailable' } })
  assert.equal(missing.solvencyAlert.active, false)
  assert.equal(missing.components.solvency.status, 'unavailable')
  assert.equal(missing.components.solvency.href, '/viabilidade')
  assert.equal(missing.total.available, 4)
  assert.equal(buildPulseIndex({ ...golden, solvency: { available: false, reason: 'motivo-desconhecido' } }).components.solvency.reason, 'calculation-error')
})

test('referências: sanitização por campo, padrão do artigo para ausente ou inválido e validação do formulário', () => {
  assert.deepEqual({ ...pulseDefaults }, { savingsTarget: 0.25, debtZeroAt: 0.4, reserveMonths: 6, solvencyTarget: 1.3, passiveYield: 0.04 })
  assert.deepEqual({ ...pulseArticleReferences }, { ...pulseDefaults, passiveYield: 0.05 })
  assert.ok(Object.isFrozen(pulseArticleReferences))
  assert.deepEqual({ ...pulseReferenceLimits.passiveYield }, { min: 0.02, max: 0.08, unit: 'percent' })
  assert.ok(Object.isFrozen(pulseDefaults) && Object.isFrozen(pulseReferenceLimits.savingsTarget))
  assert.equal(sanitizePulseReferences(undefined), null)
  assert.equal(sanitizePulseReferences('0.2'), null)
  assert.equal(sanitizePulseReferences([0.2]), null)
  assert.equal(sanitizePulseReferences({ savingsTarget: 2, debtZeroAt: '0.3', reserveMonths: Number.NaN }), null)
  assert.deepEqual(sanitizePulseReferences({ savingsTarget: 0.15, debtZeroAt: 0.1, reserveMonths: 12, solvencyTarget: Infinity, passiveYield: 0.08, other: 1 }), { savingsTarget: 0.15, reserveMonths: 12, passiveYield: 0.08 })
  // Limits are inclusive.
  assert.deepEqual(sanitizePulseReferences({ savingsTarget: 0.05, debtZeroAt: 0.6, reserveMonths: 1, solvencyTarget: 2, passiveYield: 0.02 }), { savingsTarget: 0.05, debtZeroAt: 0.6, reserveMonths: 1, solvencyTarget: 2, passiveYield: 0.02 })
  assert.equal(sanitizePulseReferences({ savingsTarget: 0.049, reserveMonths: 24.01, solvencyTarget: 0.99 }), null)
  const resolved = resolvePulseReferences({ savingsTarget: 0.15, debtZeroAt: 0.9 })
  assert.deepEqual(resolved.values, { ...pulseDefaults, savingsTarget: 0.15 })
  assert.equal(resolved.adjusted, true)
  assert.deepEqual(resolved.adjustedKeys, ['savingsTarget'])
  assert.equal(resolvePulseReferences({ ...pulseDefaults }).adjusted, false)
  assert.equal(resolvePulseReferences(null).adjusted, false)
  assert.deepEqual(validatePulseReferences({ ...pulseDefaults, savingsTarget: 0.15 }), { ...pulseDefaults, savingsTarget: 0.15 })
  assert.throws(() => validatePulseReferences({ ...pulseDefaults, savingsTarget: 0.7, reserveMonths: 0 }), error => error instanceof RangeError && error.fields.savingsTarget === 'outside-limits' && error.fields.reserveMonths === 'outside-limits' && !('debtZeroAt' in error.fields))
  // The model reports adjusted references and uses them.
  const pulse = buildPulseIndex({ ...golden, references: { savingsTarget: 0.2 } })
  assert.equal(pulse.referencesAdjusted, true)
  assert.deepEqual(pulse.adjustedReferenceKeys, ['savingsTarget'])
  assert.equal(pulse.components.savings.points, 20)
  assert.deepEqual(pulse.components.savings.reference, { key: 'savingsTarget', value: 0.2 })
  assert.equal(buildPulseIndex({ ...golden, references: { savingsTarget: 9 } }).components.savings.points, 16, 'valor inválido volta ao padrão')
})

test('referências persistem no plano: importação sanitiza, ausência mantém o plano igual e salvar não grava foto do patrimônio', () => {
  assert.deepEqual(fixture({ plan: { pulseReferences: { savingsTarget: 0.15, debtZeroAt: 5 } } }).plan.pulseReferences, { savingsTarget: 0.15 })
  assert.equal(Object.hasOwn(fixture().plan, 'pulseReferences'), false)
  assert.equal(Object.hasOwn(fixture({ plan: { pulseReferences: { savingsTarget: 'x' } } }).plan, 'pulseReferences'), false)
  const exported = JSON.parse(JSON.stringify(fixture({ plan: { pulseReferences: { reserveMonths: 9 } } })))
  assert.deepEqual(createExportableState(exported).plan.pulseReferences, { reserveMonths: 9 })

  resetState()
  const history = state.plan.wealthHistory
  setPulseReferences({ ...pulseDefaults, savingsTarget: 0.15 })
  assert.equal(state.plan.pulseReferences.savingsTarget, 0.15)
  assert.equal(state.plan.wealthHistory, history, 'wealth: false')
  assert.throws(() => setPulseReferences({ ...pulseDefaults, debtZeroAt: 0.9 }), RangeError)
  assert.equal(state.plan.pulseReferences.debtZeroAt, 0.4, 'valor fora dos limites não grava nada')
  setPulseReferences(null)
  assert.equal(Object.hasOwn(state.plan, 'pulseReferences'), false)
  resetState()
})

test('relatório: P, U e L do Pulso são as razões do Sumário executivo, já no estado partial', () => {
  const items = [...baseItems, planned('parcela', 'debt', 900)]
  const report = buildFinancialReport(fixture({ items, investments: [investment('caixa', 40000, { assetClass: 'cash' }), investment('acoes', 160000, { assetClass: 'equity', liquidity: 'restricted' })] }), { today, goals: null })
  const indicator = id => report.indicators.find(item => item.id === id)
  const pulse = report.pulse
  assert.equal(pulse.components.savings.ratio, indicator('savingsRate').value)
  assert.equal(pulse.components.credit.ratio, indicator('debtService').value)
  assert.equal(pulse.components.liquidity.ratio, indicator('emergencyReserve').value)
  assert.equal(pulse.components.savings.basis, indicator('savingsRate').basis)
  // O: 5% real on the whole financial portfolio, over the same monthly expenses of L.
  close(pulse.components.passiveIncome.ratio, 200000 * 0.04 / 12 / indicator('emergencyReserve').details.monthlyExpenses)
  assert.equal(pulse.components.passiveIncome.details.capital, 200000)
  assert.equal(pulse.components.solvency.status, 'available')
  assert.equal(report.meta.precomputed.goals, 'skipped')
  assert.ok(pulseIndicatorIds.every(id => pulse.components[id].status === 'available'))
  assert.deepEqual(report.chapterOrder.includes('pulse'), false, 'o Pulso não entra na ordem de capítulos do PDF')
  assert.deepEqual(JSON.parse(JSON.stringify(report.pulse)), report.pulse)
  assert.deepEqual(report.meta.errors, [])
})

test('solvência sem bens é igual à cobertura do Balanço dos objetivos', () => {
  const state = fixture({
    items: baseItems, investments: [investment('caixa', 150000)],
    plan: { legacyGoal: { amount: 100000, currency: 'BRL', priority: 'important' } },
    cashFlow: { annualGoals: [{ id: 'viagem', name: 'Viagem', currency: 'BRL', amount: 20000, startYear: 2027, endYear: 2040, everyYears: 1, realGrowth: 0, priority: 'aspirational' }] }
  })
  const goals = analyzeGoals(state, today, { solve: false })
  const report = buildFinancialReport(state, { today, goals })
  const solvency = report.pulse.components.solvency
  assert.equal(solvency.details.assets.nonFinancial, 0)
  close(solvency.ratio, goals.balance.fundedRatio, 1e-4)
  close(solvency.details.fundedRatio, goals.balance.fundedRatio, 1e-9)
  assert.ok(solvency.details.liabilities.legacy > 0 && solvency.details.liabilities.goalsByPriority.aspirational > 0)
  assert.equal(solvency.details.discountRate, 0.03)
  assert.deepEqual(solvency.details.limitations.map(row => row.code), ['discount-rate', 'finite-horizon', 'rented-property', 'full-current-year', 'exchange-rate'])
})

test('imóvel na solvência entra em B pelo valor do fim do ano; fora da solvência, não', () => {
  const base = { items: baseItems, investments: [investment('caixa', 150000)] }
  const without = pulseSolvency(fixture(base), finappViability(fixture(base), fixture(base).plan.finappMethod, today))
  const withHouse = fixture({ ...base, cashFlow: { nonFinancialAssets: [property()] } })
  const included = pulseSolvency(withHouse, finappViability(withHouse, withHouse.plan.finappMethod, today))
  assert.equal(included.assets.nonFinancial, 800000)
  close(included.liabilities.total, without.liabilities.total, 1e-6)
  close(included.ratio - without.ratio, 800000 / without.liabilities.total, 1e-9)
  assert.ok(Math.abs(included.ratio - included.fundedRatio) > 0.01, 'com bens, S difere da cobertura do Balanço dos objetivos')
  for (const cashFlow of [{ nonFinancialAssets: [property({ includeInSolvency: false })] }, { nonFinancialAssets: [property()], includeRealEstateInSolvency: false }]) {
    const value = fixture({ ...base, cashFlow })
    const excluded = pulseSolvency(value, finappViability(value, value.plan.finappMethod, today))
    assert.equal(excluded.assets.nonFinancial, 0)
    assert.equal(excluded.realEstate.excluded, 800000)
    close(excluded.ratio, without.ratio, 1e-9)
  }
})

test('saldo devedor fica fora dos passivos: as parcelas já estão no custo de vida', () => {
  const debt = { id: 'emprestimo', name: 'Empréstimo', kind: 'debt', currency: 'BRL', date: '2027-01-10', amount: 60000, installments: 24, annualRate: 0 }
  const value = fixture({ items: baseItems, investments: [investment('caixa', 150000)], commitments: [debt] })
  const base = finappViability(value, value.plan.finappMethod, today)
  const { flows, legacy } = goalsBalanceInputs(value, base)
  const sheet = goalsBalanceSheet(base, flows, legacy)
  const solvency = pulseSolvency(value, base)
  assert.ok(solvency.debtBalance > 0)
  close(solvency.liabilities.total, sheet.totalCommitments, 1e-6)
  const noDebt = fixture({ items: baseItems, investments: [investment('caixa', 150000)] })
  const plain = pulseSolvency(noDebt, finappViability(noDebt, noDebt.plan.finappMethod, today))
  // 24 installments of 2.500,00 in 2027 and 2028, discounted at the year ends (2 and 3 years).
  close(solvency.liabilities.living - plain.liabilities.living, 30000 / 1.03 ** 2 + 30000 / 1.03 ** 3, 0.01, 'as parcelas entram no custo de vida')
})

test('solvência: pendências da projeção viram aviso; projeção indisponível deixa S sem dados e os outros quatro aparecem', () => {
  const pending = buildFinancialReport(fixture({ items: baseItems, investments: [investment('caixa', 50000), investment('fundo', 50000, { liquidity: 'unknown' })] }), { today, goals: null })
  const note = pending.pulse.components.solvency.notes.find(row => row.code === 'pending-issues')
  assert.ok(note && note.href === '/viabilidade' && note.text.params.count.value > 0)
  assert.ok(pending.pulse.components.liquidity.notes.some(row => row.code === 'unknown-liquidity'))
  assert.equal(pulseSolvency(fixture(), null).reason, 'projection-unavailable')
  const outside = fixture({ items: baseItems, investments: [investment('caixa', 50000)], plan: { retirementMonth: '2099-01' }, cashFlow: { retirementMonth: '2099-01' } })
  assert.equal(pulseSolvency(outside, finappViability(outside, outside.plan.finappMethod, today)).reason, 'retirement-outside-horizon')
  const report = buildFinancialReport(outside, { today, goals: null })
  assert.equal(report.pulse.components.solvency.status, 'unavailable')
  assert.equal(report.pulse.total.available, 4)
  assert.equal(report.pulse.total.possible, 80)
})

test('estado vazio: o Pulso existe, sem pontos, e o relatório não registra erro', () => {
  const report = buildFinancialReport(fixture(), { today, goals: null })
  assert.ok(report.pulse)
  assert.equal(report.pulse.total.available, 0)
  assert.ok(pulseIndicatorIds.every(id => report.pulse.components[id].status === 'unavailable'))
  assert.deepEqual(report.meta.errors, [])
})

test('referências padrão (D3): hipótese de 4% dá renda de 6.666,67, cobertura de 13,9%, O = 2,8 e total 73,6', () => {
  const pulse = buildPulseIndex({ ...golden, references: undefined })
  assert.equal(pulse.referencesAdjusted, false)
  assert.equal(pulse.references.passiveYield, 0.04)
  assert.equal(pulse.components.passiveIncome.details.portfolioIncome, 6666.67)
  assert.equal(Math.round(pulse.components.passiveIncome.ratio * 1000) / 1000, 0.139)
  assert.equal(roundPoints(pulse.components.passiveIncome.points), 2.8)
  assert.equal(pulse.total.rounded, 73.6)
  assert.deepEqual(pulse.articleReferences, { ...pulseArticleReferences })
  assert.match(pulse.disclaimer.template, /adaptadas pelo Planejador Financeiro/)
})

// H6 (D1): household retirement, holder and spouse.
const household = (plan, cashFlow = {}) => ({ plan: { currentAge: 60, retirementAge: 65, ...plan }, cashFlow })
test('aposentadoria do domicílio: titular e, com cônjuge ativo, também o cônjuge até o mês de referência', () => {
  const holder = household({ retirementMonth: '2030-01' })
  assert.equal(pulseHouseholdRetirement(holder, '2030-01', today).retired, true)
  assert.equal(pulseHouseholdRetirement(holder, '2029-12', today).retired, false)
  // Cash-flow month first, as in finappViability.
  assert.equal(pulseHouseholdRetirement(household({ retirementMonth: '2040-01' }, { retirementMonth: '2030-01' }), '2030-06', today).retired, true)
  const couple = household({ retirementMonth: '2030-01', spouseEnabled: true, spouseRetirementMonth: '2033-01' })
  assert.equal(pulseHouseholdRetirement(couple, '2031-06', today).retired, false)
  assert.equal(pulseHouseholdRetirement(couple, '2033-01', today).retired, true)
  assert.equal(pulseHouseholdRetirement(household({ retirementMonth: '2030-01', spouseEnabled: true }), '2031-06', today).retired, false, 'cônjuge ativo sem mês: não aposentado')
  // Without any month, the age-based month; an invalid age = not retired.
  assert.equal(pulseHouseholdRetirement(household({ currentAge: 65, retirementAge: 65 }), '2026-11', new Date('2026-11-03T12:00:00Z')).retired, true)
  assert.equal(pulseHouseholdRetirement(household({ currentAge: 66, retirementAge: 65 }), '2026-11', today).retired, false, 'prazo inválido lança erro: não aposentado')
  assert.equal(pulseHouseholdRetirement(household({ currentAge: null, retirementAge: null }), '2026-10', today).retired, false)
})

test('aposentado: P não se aplica, sem pontos, fora do mais fraco e do total "de 80"', () => {
  const pulse = buildPulseIndex({ ...golden, savings: { ...golden.savings, ratio: -0.05 }, retired: true })
  const savings = pulse.components.savings
  assert.equal(savings.status, 'not-applicable')
  assert.equal(savings.points, null)
  assert.equal(savings.ratio, null)
  assert.equal(savings.details.savingsRate, -0.05, 'a taxa fica só como informação')
  assert.match(savings.sentence.template, /^Na aposentadoria, poupar deixa de ser referência/)
  assert.equal(pulse.retired, true)
  assert.equal(pulse.total.scale, 80)
  assert.equal(pulse.total.possible, 80)
  assert.equal(pulse.total.notApplicable, 1)
  assert.equal(pulse.total.complete, true)
  assert.equal(pulse.total.rounded, 58.3)
  assert.equal(formatReportText(pulse.total.sentence), 'Pulso 58,3 de 80. Na aposentadoria, a Poupança fica fora do total.')
  assert.deepEqual(pulse.weakest.ids, ['passiveIncome'])
  // With another indicator without data, the partial sentence.
  const partial = buildPulseIndex({ ...golden, retired: true, solvency: { available: false, reason: 'projection-unavailable' } })
  assert.equal(partial.total.possible, 60)
  assert.match(formatReportText(partial.total.sentence), /^\d+,\d de 60 pontos possíveis\. 1 indicador\(es\) sem dados/)
  // Pure scoring: not applicable leaves the scale even with a ratio.
  const score = scorePulse({ savings: 0, credit: 0, liquidity: 6, solvency: 1.3, passiveIncome: 1 }, pulseDefaults, { notApplicable: ['savings'] })
  assert.equal(score.components.savings.points, null)
  assert.equal(score.total.rounded, 80)
  assert.deepEqual(score.weakest.ids, ['credit', 'liquidity', 'solvency', 'passiveIncome'])
})

test('O com benefícios e aluguéis (D2): parcelas separadas, limite de 100% e carteira vazia com benefício', () => {
  const input = { ...golden, references: undefined, currency: 'BRL', passiveIncome: { hasPortfolio: true, capital: 1200000, monthlyExpenses: 20000, benefits: 6000, rents: 2000 } }
  let pulse = buildPulseIndex(input)
  let o = pulse.components.passiveIncome
  assert.deepEqual([o.details.portfolioIncome, o.details.benefits, o.details.rents, o.details.monthlyIncome], [4000, 6000, 2000, 12000])
  close(o.ratio, 0.6)
  assert.equal(roundPoints(o.points), 12)
  assert.match(formatReportText(o.sentence).replace(/\s/g, ' '), /Hoje, 60% das despesas: carteira R\$ 4\.000, aposentadorias e benefícios R\$ 6\.000, aluguéis R\$ 2\.000\.$/)
  pulse = buildPulseIndex({ ...input, passiveIncome: { ...input.passiveIncome, monthlyExpenses: 10000 } })
  close(pulse.components.passiveIncome.ratio, 1.2)
  assert.equal(pulse.components.passiveIncome.points, 20)
  pulse = buildPulseIndex({ ...input, passiveIncome: { hasPortfolio: false, capital: 0, monthlyExpenses: 10000, benefits: 6000, rents: 0 } })
  o = pulse.components.passiveIncome
  assert.equal(o.status, 'available')
  close(o.ratio, 0.6)
  assert.equal(roundPoints(o.points), 12)
  assert.equal(buildPulseIndex({ ...input, passiveIncome: { hasPortfolio: false, monthlyExpenses: 10000, benefits: 0, rents: 0 } }).components.passiveIncome.reason, 'no-portfolio')
  assert.equal(buildPulseIndex({ ...input, passiveIncome: { hasPortfolio: false, monthlyExpenses: 0, benefits: 6000 } }).components.passiveIncome.reason, 'no-expenses')
})

test('nota de dupla contagem (D4): benefício em pagamento e investimento de previdência com saldo', () => {
  const input = { ...golden, passiveIncome: { hasPortfolio: true, capital: 1200000, monthlyExpenses: 20000, benefits: 6000, rents: 0, pensionBalance: true } }
  const note = buildPulseIndex(input).components.passiveIncome.notes.find(row => row.code === 'pension-double-count')
  assert.ok(note && note.href === '/carteira')
  assert.match(note.text.template, /não contar duas vezes/)
  assert.deepEqual(buildPulseIndex({ ...input, passiveIncome: { ...input.passiveIncome, benefits: 0 } }).components.passiveIncome.notes, [])
  assert.deepEqual(buildPulseIndex({ ...input, passiveIncome: { ...input.passiveIncome, pensionBalance: false } }).components.passiveIncome.notes, [])
})

test('relatório (H6): só aposentadoria e aluguéis do mês entram em O; aposentado tem P fora; previdência na base com nota', () => {
  const items = [planned('salario', 'salary', 10000), planned('beneficio', 'pension', 6000), planned('aluguel', 'rent-income', 2000), planned('rend', 'investment-income', 500), planned('reemb', 'refund', 300), planned('moradia', 'housing', 20000)]
  const state = fixture({ items, investments: [investment('caixa', 200000), investment('bvk', 1000000, { assetClass: 'pension', liquidity: 'restricted' })], plan: { currentAge: 66, retirementMonth: '2026-01' }, cashFlow: { retirementMonth: '2026-01' } })
  const report = buildFinancialReport(state, { today, goals: null })
  const pulse = report.pulse
  const o = pulse.components.passiveIncome
  assert.equal(o.details.benefits, 6000)
  assert.equal(o.details.rents, 2000)
  assert.equal(o.details.capital, 1200000, 'a previdência restrita entra na base (D4)')
  close(o.ratio, (1200000 * 0.04 / 12 + 8000) / report.indicators.find(item => item.id === 'emergencyReserve').details.monthlyExpenses)
  assert.ok(o.notes.some(row => row.code === 'pension-double-count'))
  assert.equal(pulse.retired, true)
  assert.equal(pulse.components.savings.status, 'not-applicable')
  assert.equal(pulse.total.scale, 80)
  // Before retirement the same household counts P.
  const working = buildFinancialReport(fixture({ items, investments: [investment('caixa', 200000)] }), { today, goals: null })
  assert.equal(working.pulse.retired, false)
  assert.equal(working.pulse.components.savings.status, 'available')
})
