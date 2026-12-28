/**
 * Índice Pulso (docs/product/indice-pulso.md). Método: Michael Viriato,
 * "Você sabe como está sua saúde financeira? Cinco indicadores para avaliá-la",
 * Folha de S.Paulo, coluna De Grão em Grão, 21/12/2026.
 *
 * Cinco indicadores de 0 a 20 pontos, na ordem P-U-L-S-O:
 * - P Poupança: poupado ÷ renda do período, min(taxa / meta, 1) × 20.
 * - U Uso do crédito: parcelas ÷ renda do mês, 20 × (1 − razão / limite).
 * - L Liquidez: resgate imediato ÷ despesa mensal, min(meses / referência, 1) × 20.
 * - S Solvência: ativos ampliados ÷ passivos ampliados, min(razão / referência, 1) × 20.
 * - O Origem da renda: (aplicações × hipótese ÷ 12 + benefícios + aluguéis do
 *   mês) ÷ despesa mensal, min(cobertura, 1) × 20 (D2). Hipótese padrão de 4%
 *   real (D3); o artigo usa 5% (pulseArticleReferences).
 *
 * Pontos limitados a [0, 20], guardados sem arredondar; a interface mostra 1
 * casa. O total exibido é a soma dos pontos já arredondados.
 * Indicador sem dados fica 'unavailable', com pontos null: não vira 0 nem 20,
 * e o total passa a valer "de 20 × disponíveis". Na aposentadoria do domicílio
 * (D1), P fica 'not-applicable', fora do total e do mais fraco ("de 80").
 *
 * Funções puras. Dinheiro sai cru (a máscara de valores ocultos é da interface).
 * Textos são { template, params }, como no modelo do relatório.
 * Educativo: as referências são ilustrativas, não recomendação.
 */
import { goalsBalanceInputs, goalsBalanceSheet } from './goals-planning.js'
import { goalPriorities } from './goal-settings.js'
import { retirementMonth, spouseRetirementMonth } from './cash-flow-timeline.js'

export const pulseModelVersion = 1
export const pulseMaxPoints = 20
// Below this ratio, the solvency alert shows whatever the score.
export const pulseSolvencyAlertBelow = 1
export const pulseIndicatorIds = Object.freeze(['savings', 'credit', 'liquidity', 'solvency', 'passiveIncome'])
export const pulseMethodSource = 'Michael Viriato, Folha de S.Paulo, coluna De Grão em Grão, 21/12/2026'

// Default references. Separate from reportThresholds (Sumário executivo) on purpose.
// The income assumption of O is 4% real net, the Legado rate of chapter 11
// (retirementMultipleSettings.realRate); the article uses 5% (D3).
export const pulseDefaults = Object.freeze({ savingsTarget: 0.25, debtZeroAt: 0.4, reserveMonths: 6, solvencyTarget: 1.3, passiveYield: 0.04 })
export const pulseArticleReferences = Object.freeze({ ...pulseDefaults, passiveYield: 0.05 })
export const pulseReferenceLimits = Object.freeze({
  savingsTarget: Object.freeze({ min: 0.05, max: 0.6, unit: 'percent' }),
  debtZeroAt: Object.freeze({ min: 0.2, max: 0.6, unit: 'percent' }),
  reserveMonths: Object.freeze({ min: 1, max: 24, unit: 'months' }),
  solvencyTarget: Object.freeze({ min: 1, max: 2, unit: 'ratio' }),
  passiveYield: Object.freeze({ min: 0.02, max: 0.08, unit: 'percent' })
})
export const pulseReferenceKeys = Object.freeze(Object.keys(pulseDefaults))

export const pulseIndicators = Object.freeze({
  savings: Object.freeze({ letter: 'P', label: 'Poupança', unit: 'percent', reference: 'savingsTarget', href: '/orcamento' }),
  credit: Object.freeze({ letter: 'U', label: 'Uso do crédito', unit: 'percent', reference: 'debtZeroAt', href: '/calendario' }),
  liquidity: Object.freeze({ letter: 'L', label: 'Liquidez', unit: 'months', reference: 'reserveMonths', href: '/carteira' }),
  solvency: Object.freeze({ letter: 'S', label: 'Solvência', unit: 'ratio', reference: 'solvencyTarget', href: '/objetivos' }),
  passiveIncome: Object.freeze({ letter: 'O', label: 'Origem da renda', unit: 'percent', reference: 'passiveYield', href: '/carteira' })
})

// Declared limitations of the extended balance sheet (spec "Solvência").
export const pulseSolvencyLimitations = Object.freeze([
  Object.freeze({ code: 'discount-rate', text: 'Ativos e passivos são descontados pela taxa real do plano; a relação muda com a taxa.' }),
  Object.freeze({ code: 'finite-horizon', text: 'Receitas e despesas param na idade-alvo; os bens contam pelo valor de hoje. Parcelas que vencem depois do horizonte não entram.' }),
  Object.freeze({ code: 'rented-property', text: 'Um imóvel alugado conta duas vezes: o bem e o aluguel futuro. O aluguel que um imóvel próprio poupa não entra nas despesas. A opção de imóveis na solvência permite tirá-lo da conta.' }),
  Object.freeze({ code: 'full-current-year', text: 'O ano corrente entra inteiro, inclusive os meses já passados, nos dois lados.' }),
  Object.freeze({ code: 'exchange-rate', text: 'A solvência usa o câmbio da avaliação anual; liquidez e origem da renda usam o câmbio atual.' })
])

const eps = 1e-9
const finite = Number.isFinite
const clamp = value => Math.min(pulseMaxPoints, Math.max(0, value))
const text = (template, params = {}) => ({ template, params })
const pct = value => ({ value, unit: 'percent' })
const monthPattern = /^(20|21)\d{2}-(0[1-9]|1[0-2])$/
const money = value => finite(value) ? (Math.round(value * 100) / 100 || 0) : null

// Half up to one decimal. Points are never negative, so a tiny bias is enough
// to avoid 74,25 landing on 74,2 by binary representation.
export function roundPoints(value) {
  return finite(value) ? Math.round(value * 10 + eps) / 10 : null
}

function validReference(key, value) {
  const limit = pulseReferenceLimits[key]
  return typeof value === 'number' && finite(value) && value >= limit.min - eps && value <= limit.max + eps
}

// For storage (plan.pulseReferences): keeps only valid keys, drops the rest.
// Returns null when nothing valid is left, so older plans round-trip unchanged.
export function sanitizePulseReferences(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null
  const clean = {}
  for (const key of pulseReferenceKeys) if (validReference(key, source[key])) clean[key] = source[key]
  return Object.keys(clean).length ? clean : null
}

// For the form of Meu plano: every key must be valid, otherwise nothing is
// saved. The error carries one message per invalid field in error.fields.
export function validatePulseReferences(source) {
  const fields = {}
  const clean = {}
  for (const key of pulseReferenceKeys) {
    const value = source?.[key]
    if (validReference(key, value)) clean[key] = value
    else fields[key] = 'outside-limits'
  }
  if (Object.keys(fields).length) {
    const error = new RangeError('Há referências do Pulso fora dos limites.')
    error.fields = fields
    throw error
  }
  return clean
}

// References in use: each missing or invalid key falls back to the default value.
export function resolvePulseReferences(source) {
  const saved = sanitizePulseReferences(source) || {}
  const values = { ...pulseDefaults, ...saved }
  const adjustedKeys = pulseReferenceKeys.filter(key => Math.abs(values[key] - pulseDefaults[key]) > eps)
  return { values, adjusted: adjustedKeys.length > 0, adjustedKeys }
}

// Points of one indicator from its ratio. null = no data. For U, Infinity
// means installments with no income (0 points); 0 means no installments (20).
export function pulsePoints(id, ratio, references = pulseDefaults) {
  if (typeof ratio !== 'number' || Number.isNaN(ratio)) return null
  const refs = { ...pulseDefaults, ...references }
  switch (id) {
    case 'savings': return clamp(Math.min(ratio / refs.savingsTarget, 1) * pulseMaxPoints)
    case 'credit': return ratio === Infinity ? 0 : clamp(pulseMaxPoints * (1 - ratio / refs.debtZeroAt))
    case 'liquidity': return clamp(Math.min(ratio / refs.reserveMonths, 1) * pulseMaxPoints)
    case 'solvency': return clamp(Math.min(ratio / refs.solvencyTarget, 1) * pulseMaxPoints)
    case 'passiveIncome': return clamp(Math.min(ratio, 1) * pulseMaxPoints)
    default: throw new RangeError(`Indicador do Pulso desconhecido: ${id}`)
  }
}

// Pure scoring of the five ratios. ratios: { savings, credit, liquidity,
// solvency, passiveIncome }, each a number or null (no data). Indicators in
// options.notApplicable (P in retirement, D1) score null and leave the scale.
export function scorePulse(ratios = {}, references = pulseDefaults, { notApplicable = [] } = {}) {
  const refs = { ...pulseDefaults, ...references }
  const skipped = new Set(notApplicable)
  const applicable = pulseIndicatorIds.filter(id => !skipped.has(id))
  const components = Object.fromEntries(pulseIndicatorIds.map(id => [id, { ratio: skipped.has(id) ? null : ratios[id] ?? null, points: skipped.has(id) ? null : pulsePoints(id, ratios[id] ?? null, refs) }]))
  const available = applicable.filter(id => components[id].points !== null)
  const points = available.reduce((sum, id) => sum + components[id].points, 0)
  // The shown total is the sum of the shown points, so the five bars always add
  // up on screen. The weakest is picked on shown points, so bars that read the
  // same are marked together.
  const shown = id => roundPoints(components[id].points)
  const rounded = available.length ? Math.round(available.reduce((sum, id) => sum + shown(id), 0) * 10) / 10 : 0
  const lowest = available.length ? Math.min(...available.map(shown)) : null
  const weakest = lowest === null ? [] : available.filter(id => shown(id) <= lowest + eps)
  const solvency = components.solvency.ratio
  return {
    components,
    total: { points, rounded, possible: pulseMaxPoints * available.length, scale: pulseMaxPoints * applicable.length, available: available.length, unavailable: applicable.length - available.length, notApplicable: pulseIndicatorIds.length - applicable.length, complete: available.length === applicable.length },
    weakest: { ids: weakest, points: lowest },
    solvencyAlert: typeof solvency === 'number' && finite(solvency) && solvency < pulseSolvencyAlertBelow - eps
  }
}

// D1. The household is retired when the holder and, with an active spouse,
// the spouse already retired in the reference month. Same holder priority as
// finappViability. Any doubt (error, spouse without a month) = not retired.
export function pulseHouseholdRetirement(state, referenceMonth, today = new Date()) {
  const plan = state?.plan || {}
  let holder = state?.cashFlow?.retirementMonth || plan.retirementMonth || null
  if (!holder) { try { holder = retirementMonth(plan, today) } catch { holder = null } }
  let spouse = null
  if (plan.spouseEnabled) { try { spouse = spouseRetirementMonth(plan, today) } catch { spouse = null } }
  const done = month => typeof month === 'string' && monthPattern.test(month) && month <= referenceMonth
  const retired = done(holder) && (!plan.spouseEnabled || done(spouse))
  return { retired, holderMonth: holder, spouseMonth: plan.spouseEnabled ? spouse : null }
}

// Extended balance sheet of the S indicator, on the goals balance sheet of
// the annual engine (base = finappViability). A + B + C + D over E + F + G.
// The debt balance is not a liability: its installments are already in E.
export function pulseSolvency(state, base) {
  if (!base?.rows?.length) return { available: false, reason: 'projection-unavailable' }
  const retirementYear = base.retirement ? base.retirement.slice(0, 4) : null
  if (!retirementYear || !base.rows.some(row => row.year >= retirementYear)) return { available: false, reason: 'retirement-outside-horizon' }
  const { flows, legacy } = goalsBalanceInputs(state, base)
  const balance = goalsBalanceSheet(base, flows, legacy)
  const first = base.rows[0]
  const nonFinancial = Math.max(0, (first.assets || 0) - (first.excludedRealEstateAssets || 0))
  const goals = goalPriorities.reduce((sum, priority) => sum + balance.commitments[priority], 0)
  const assets = { financial: balance.resources.financial, nonFinancial, income: balance.resources.income, pension: balance.resources.pension }
  const liabilities = { living: balance.commitments.living, goals, goalsByPriority: Object.fromEntries(goalPriorities.map(priority => [priority, balance.commitments[priority]])), legacy: balance.commitments.legacy }
  const totalAssets = assets.financial + assets.nonFinancial + assets.income + assets.pension
  const totalLiabilities = liabilities.living + liabilities.goals + liabilities.legacy
  if (!(totalLiabilities > eps)) return { available: false, reason: 'no-commitments' }
  return {
    available: true,
    ratio: totalAssets / totalLiabilities,
    fundedRatio: balance.fundedRatio,
    discountRate: balance.rate,
    horizon: { startYear: Number(first.year), endYear: Number(base.rows.at(-1).year) },
    assets: { ...assets, total: totalAssets },
    liabilities: { ...liabilities, total: totalLiabilities },
    realEstate: { total: first.realEstateAssets || 0, excluded: first.excludedRealEstateAssets || 0, filterOn: state.cashFlow?.includeRealEstateInSolvency !== false },
    // Information only, outside the ratio (end of the current year, same date as B).
    debtBalance: first.liabilities || 0,
    pendingIssues: base.pendingIssues?.length || 0
  }
}

const reasons = {
  'no-income': { template: 'Sem receita no período. Cadastre as receitas para medir a poupança.', href: '/orcamento' },
  'empty-budget': { template: 'O orçamento do mês de referência está vazio. Cadastre receitas e despesas planejadas.', href: '/orcamento' },
  'no-portfolio': { template: 'Carteira não detalhada. Cadastre cada investimento com saldo e liquidez.', href: '/carteira' },
  'no-expenses': { template: 'Sem despesas previstas no mês de referência.', href: '/orcamento' },
  'projection-unavailable': { template: 'Projeção indisponível. Revise o horizonte e as premissas do plano.', href: '/viabilidade' },
  'retirement-outside-horizon': { template: 'A aposentadoria não está dentro do horizonte projetado.', href: '/viabilidade' },
  'no-commitments': { template: 'Sem despesas nem objetivos projetados até o horizonte.', href: '/orcamento' },
  'calculation-error': { template: 'Não foi possível calcular este indicador.', href: '/viabilidade' }
}

function unavailableComponent(id, reason, references) {
  const definition = pulseIndicators[id]
  return {
    id, letter: definition.letter, label: definition.label, status: 'unavailable', unit: definition.unit,
    ratio: null, points: null, reference: { key: definition.reference, value: references[definition.reference] },
    reason, sentence: text(reasons[reason].template), href: reasons[reason].href, notes: [], details: {}
  }
}

function notApplicableComponent(id, references, details) {
  const definition = pulseIndicators[id]
  return {
    id, letter: definition.letter, label: definition.label, status: 'not-applicable', unit: definition.unit,
    ratio: null, points: null, reference: { key: definition.reference, value: references[definition.reference] },
    reason: 'retired', sentence: text('Na aposentadoria, poupar deixa de ser referência. A Poupança fica fora do total.'), href: definition.href, notes: [], details
  }
}

function availableComponent(id, { ratio, points, references, sentence, reason = null, basis = null, notes = [], details = {} }) {
  const definition = pulseIndicators[id]
  return {
    id, letter: definition.letter, label: definition.label, status: 'available', unit: definition.unit,
    // U without income scores by rule (0 or 20) but has no ratio, like debtService.
    ratio: finite(ratio) && !reason ? ratio : null, points, reference: { key: definition.reference, value: references[definition.reference] },
    reason, sentence, href: definition.href, ...(basis ? { basis } : {}), notes, details
  }
}

/**
 * Pulse model from the inputs the financial report already computed, so the
 * P, U and L ratios are the very values of the Sumário executivo.
 *
 * input.savings:       { ratio, basis, income, consumption, savings, months, investmentIncome }
 * input.credit:        { ratio, monthly, income, plannedExpenses, month }
 * input.liquidity:     { ratio, hasPortfolio, monthlyExpenses, available, unknown, total, staleBalances }
 * input.passiveIncome: { hasPortfolio, capital, monthlyExpenses, benefits, rents, pensionBalance }
 * input.solvency:      result of pulseSolvency, or { available: false, reason }
 * input.references:    raw plan.pulseReferences
 * input.targetAge:     plan.targetAge, for the S sentence
 * input.retired:       household retired in the reference month (D1)
 * input.currency:      plan currency, for the money params of the O sentence
 */
export function buildPulseIndex(input) {
  const { values: references, adjusted, adjustedKeys } = resolvePulseReferences(input.references)
  const ratios = {}
  const parts = {}

  // P. Same ratio as indicators.savingsRate. In retirement (D1) the rate is
  // information only, in details.
  const savings = input.savings || {}
  const retired = input.retired === true
  if (retired) parts.savings = { notApplicable: true, details: { savingsRate: finite(savings.ratio) ? savings.ratio : null, basis: savings.basis || null, income: money(savings.income), consumption: money(savings.consumption), savings: money(savings.savings), months: [...(savings.months || [])], monthCount: (savings.months || []).length } }
  else if (finite(savings.ratio)) {
    ratios.savings = savings.ratio
    parts.savings = { basis: savings.basis || null,
      sentence: text('Poupança: quanto da renda do ano virou patrimônio. Foram {rate}; a referência do Pulso é {target}.', { rate: { value: savings.ratio, unit: 'percent', signed: savings.ratio < 0 }, target: pct(references.savingsTarget) }),
      notes: savings.investmentIncome ? [{ code: 'investment-income', text: text('Há receitas na categoria Rendimentos. Se vierem da carteira, a poupança e a solvência ficam infladas.'), href: '/orcamento' }] : [],
      details: { income: money(savings.income), consumption: money(savings.consumption), savings: money(savings.savings), months: [...(savings.months || [])], monthCount: (savings.months || []).length } }
  } else parts.savings = 'no-income'

  // U. Same ratio as indicators.debtService; extra rules without income.
  const credit = input.credit || {}
  const creditDetails = { monthly: money(credit.monthly), income: money(credit.income), month: credit.month || null }
  if (finite(credit.ratio)) {
    ratios.credit = credit.ratio
    parts.credit = { details: creditDetails,
      sentence: credit.monthly > 0.005
        ? text('Uso do crédito: quanto da renda do mês vai para prestações. Hoje, {rate}; com {limit} ou mais, o indicador zera.', { rate: pct(credit.ratio), limit: pct(references.debtZeroAt) })
        : text('Sem parcelas de dívida no mês de referência.') }
  } else if (!(credit.income > 0) && !(credit.plannedExpenses > 0)) parts.credit = 'empty-budget'
  else if (credit.monthly > 0.005) {
    ratios.credit = Infinity
    parts.credit = { reason: 'debt-without-income', details: creditDetails, sentence: text('Há parcelas e nenhuma receita no mês.') }
  } else {
    ratios.credit = 0
    parts.credit = { reason: 'no-debt-no-income', details: creditDetails, sentence: text('Sem parcelas de dívida no mês de referência.') }
  }

  // L. Same ratio as indicators.emergencyReserve.
  const liquidity = input.liquidity || {}
  if (!liquidity.hasPortfolio) parts.liquidity = 'no-portfolio'
  else if (!(liquidity.monthlyExpenses > 0) || !finite(liquidity.ratio)) parts.liquidity = 'no-expenses'
  else {
    ratios.liquidity = liquidity.ratio
    const notes = []
    const unknownShare = liquidity.total > 0 ? liquidity.unknown / liquidity.total : 0
    if (unknownShare > eps) notes.push({ code: 'unknown-liquidity', text: text('{share} da carteira sem liquidez informada; a reserva pode estar subestimada.', { share: pct(unknownShare) }), href: '/carteira' })
    if (liquidity.staleBalances > 0) notes.push({ code: 'stale-balances', text: text('{count} investimento(s) sem saldo atualizado nos últimos 90 dias.', { count: { value: liquidity.staleBalances, unit: 'count' } }), href: '/carteira' })
    parts.liquidity = { notes,
      sentence: text('Liquidez: por quantos meses o dinheiro de resgate imediato paga as despesas sem renda. Hoje, {months} meses; a referência é {target} meses.', { months: { value: liquidity.ratio, unit: 'months' }, target: { value: references.reserveMonths, unit: 'months' } }),
      details: { available: money(liquidity.available), monthlyExpenses: money(liquidity.monthlyExpenses), unknown: money(liquidity.unknown), unknownShare } }
  }

  // S. Extended balance sheet.
  const solvency = input.solvency || { available: false, reason: 'projection-unavailable' }
  if (!solvency.available) parts.solvency = reasons[solvency.reason] ? solvency.reason : 'calculation-error'
  else {
    ratios.solvency = solvency.ratio
    const notes = solvency.pendingIssues > 0 ? [{ code: 'pending-issues', text: text('A projeção tem {count} pendência(s).', { count: { value: solvency.pendingIssues, unit: 'count' } }), href: '/viabilidade' }] : []
    parts.solvency = { notes,
      sentence: text('Solvência: se tudo o que você tem e vai receber, em valores de hoje, cobre o que pretende gastar até os {age} anos. A relação é {ratio}; a referência é {target}.', { age: { value: input.targetAge ?? null, unit: 'age' }, ratio: { value: solvency.ratio, unit: 'ratio' }, target: { value: references.solvencyTarget, unit: 'ratio' } }),
      details: {
        discountRate: solvency.discountRate, horizon: { ...solvency.horizon }, fundedRatio: solvency.fundedRatio,
        assets: Object.fromEntries(Object.entries(solvency.assets).map(([key, value]) => [key, money(value)])),
        liabilities: { living: money(solvency.liabilities.living), goals: money(solvency.liabilities.goals), goalsByPriority: Object.fromEntries(Object.entries(solvency.liabilities.goalsByPriority).map(([key, value]) => [key, money(value)])), legacy: money(solvency.liabilities.legacy), total: money(solvency.liabilities.total) },
        realEstate: { total: money(solvency.realEstate.total), excluded: money(solvency.realEstate.excluded), filterOn: solvency.realEstate.filterOn },
        debtBalance: money(solvency.debtBalance),
        pendingIssues: solvency.pendingIssues,
        limitations: pulseSolvencyLimitations.map(row => ({ code: row.code, text: text(row.text) }))
      } }
  }

  // O (D2, D4). Portfolio income at the assumed yield on every investment,
  // restricted pension included, plus retirement benefits and rents planned in
  // the reference month. Salary, investment income, refunds and other income
  // stay out (investment income would count the portfolio return twice).
  const passive = input.passiveIncome || {}
  const benefits = Math.max(0, Number(passive.benefits) || 0)
  const rents = Math.max(0, Number(passive.rents) || 0)
  if (!passive.hasPortfolio && !(benefits + rents > 0.005)) parts.passiveIncome = 'no-portfolio'
  else if (!(passive.monthlyExpenses > 0)) parts.passiveIncome = 'no-expenses'
  else {
    const capital = passive.hasPortfolio ? Math.max(0, Number(passive.capital) || 0) : 0
    const portfolioIncome = capital * references.passiveYield / 12
    const monthlyIncome = portfolioIncome + benefits + rents
    ratios.passiveIncome = monthlyIncome / passive.monthlyExpenses
    const cur = value => ({ value: money(value), unit: 'currency', currency: input.currency || null })
    parts.passiveIncome = {
      sentence: benefits + rents > 0.005
        ? text('Origem da renda: quanto do custo de vida já é pago sem depender do trabalho. Hoje, {rate} das despesas: carteira {portfolio}, aposentadorias e benefícios {benefits}, aluguéis {rents}.', { rate: pct(ratios.passiveIncome), portfolio: cur(portfolioIncome), benefits: cur(benefits), rents: cur(rents) })
        : text('Origem da renda: quanto do custo de vida já é pago sem depender do trabalho. Hoje, {rate} das despesas.', { rate: pct(ratios.passiveIncome) }),
      notes: benefits > 0.005 && passive.pensionBalance ? [{ code: 'pension-double-count', text: text('Há benefício de aposentadoria em pagamento e saldo de previdência na Carteira. Se o saldo já foi convertido no benefício, atualize-o na Carteira para não contar duas vezes.'), href: '/carteira' }] : [],
      details: { capital: money(capital), passiveYield: references.passiveYield, portfolioIncome: money(portfolioIncome), benefits: money(benefits), rents: money(rents), monthlyIncome: money(monthlyIncome), monthlyExpenses: money(passive.monthlyExpenses) }
    }
  }

  const score = scorePulse(Object.fromEntries(pulseIndicatorIds.map(id => [id, id in ratios ? ratios[id] : null])), references, { notApplicable: retired ? ['savings'] : [] })
  const components = Object.fromEntries(pulseIndicatorIds.map(id => {
    const part = parts[id]
    if (typeof part === 'string') return [id, unavailableComponent(id, part, references)]
    if (part.notApplicable) return [id, notApplicableComponent(id, references, part.details)]
    return [id, availableComponent(id, { ...part, ratio: ratios[id], points: score.components[id].points, references })]
  }))
  const weakestNames = score.weakest.ids.map(id => pulseIndicators[id].label)
  const total = score.total
  return {
    version: pulseModelVersion,
    method: { source: pulseMethodSource, maxPoints: pulseMaxPoints },
    references: { ...references },
    referenceDefaults: { ...pulseDefaults },
    articleReferences: { ...pulseArticleReferences },
    retired,
    referencesAdjusted: adjusted,
    adjustedReferenceKeys: adjustedKeys,
    order: [...pulseIndicatorIds],
    components,
    total: {
      ...total,
      sentence: total.complete && total.notApplicable
        ? text('Pulso {total} de {scale}. Na aposentadoria, a Poupança fica fora do total.', { total: { value: total.rounded, unit: 'points' }, scale: { value: total.scale, unit: 'count' } })
        : total.complete
          ? text('Pulso {total} de 100. A composição diz mais que o total: famílias com o mesmo Pulso podem estar em situações bem diferentes.', { total: { value: total.rounded, unit: 'points' } })
          : total.available
            ? text('{total} de {possible} pontos possíveis. {count} indicador(es) sem dados ficam fora da conta.', { total: { value: total.rounded, unit: 'points' }, possible: { value: total.possible, unit: 'count' }, count: { value: total.unavailable, unit: 'count' } })
            : text('Sem dados para calcular o Pulso.')
    },
    weakest: {
      ids: score.weakest.ids,
      points: score.weakest.points,
      sentence: score.weakest.ids.length
        ? text(score.weakest.ids.length > 1 ? 'Os componentes mais fracos são {name}, com {points} de 20 cada. Um total alto não compensa um componente fraco.' : 'O componente mais fraco é {name}, com {points} de 20. Um total alto não compensa um componente fraco.', { name: { value: weakestNames.length > 1 ? `${weakestNames.slice(0, -1).join(', ')} e ${weakestNames.at(-1)}` : weakestNames[0], unit: 'text' }, points: { value: score.weakest.points, unit: 'points' } })
        : null
    },
    solvencyAlert: {
      active: score.solvencyAlert,
      threshold: pulseSolvencyAlertBelow,
      sentence: score.solvencyAlert ? text('Solvência abaixo de 1: os recursos atuais e futuros projetados não cobrem os compromissos assumidos. O alerta vale qualquer que seja o total.') : null
    },
    disclaimer: text('Referências ilustrativas do método Pulso (Michael Viriato, Folha, 21/12/2026), adaptadas pelo Planejador Financeiro e ajustáveis em Meu plano. Conteúdo informativo, não é recomendação de investimento.')
  }
}
