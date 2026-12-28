/**
 * Motor de projeção financeira do Planejador Financeiro.
 * Todos os valores monetários usam a moeda base do cenário e as taxas usam formato decimal.
 */

import { resolveInvestmentRealReturn, investmentAccumulationFactors, validateAnnualRealReturns } from './investment-returns.js'
import { incomeFromAssets, retirementTarget } from './retirement-target.js'

const numericFields = [
  'currentAge',
  'retirementAge',
  'currentAssets',
  'monthlyContribution',
  'annualRealReturn',
  'targetMonthlyIncome',
  'expectedMonthlyBenefit',
  'annualWithdrawalRate'
]

export function validateProjectionInput(input) {
  for (const field of numericFields) {
    if (!Number.isFinite(input[field])) {
      throw new TypeError(`O campo ${field} precisa ser um número válido.`)
    }
  }

  if (input.currentAge < 16 || input.currentAge > 100) {
    throw new RangeError('A idade atual deve estar entre 16 e 100 anos.')
  }

  if (input.retirementAge <= input.currentAge || input.retirementAge > 100) {
    throw new RangeError('A idade de aposentadoria deve ser maior que a idade atual.')
  }

  const nonNegativeFields = [
    'currentAssets',
    'monthlyContribution',
    'targetMonthlyIncome',
    'expectedMonthlyBenefit'
  ]

  for (const field of nonNegativeFields) {
    if (input[field] < 0) {
      throw new RangeError(`O campo ${field} não pode ser negativo.`)
    }
  }

  if (input.annualRealReturn <= -1 || input.annualRealReturn > 1) {
    throw new RangeError('O retorno real anual deve estar entre -100% e 100%.')
  }

  if (input.annualInflation !== undefined
    && (!Number.isFinite(input.annualInflation) || input.annualInflation <= -1 || input.annualInflation > 1)) {
    throw new RangeError('A inflação anual deve estar entre -100% e 100%.')
  }

  if (input.annualWithdrawalRate <= 0 || input.annualWithdrawalRate > 1) {
    throw new RangeError('A taxa de retirada deve estar entre 0% e 100%.')
  }

  if (input.spouseEnabled) {
    if (!Number.isFinite(input.spouseExpectedMonthlyBenefit) || input.spouseExpectedMonthlyBenefit < 0) {
      throw new RangeError('O benefício previdenciário do cônjuge não pode ser negativo.')
    }
    if (!input.spouseRetirementMonth && !(Number.isFinite(input.spouseCurrentAge) && Number.isFinite(input.spouseRetirementAge))) {
      throw new TypeError('Informe a idade atual e de aposentadoria do cônjuge, ou o mês de aposentadoria.')
    }
    if (Number.isFinite(input.spouseCurrentAge) && Number.isFinite(input.spouseRetirementAge) && input.spouseRetirementAge <= input.spouseCurrentAge) {
      throw new RangeError('A idade de aposentadoria do cônjuge deve ser maior que a idade atual dele.')
    }
  }
}

function monthKey(value) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) throw new TypeError('A data de referência não é válida.')
  return date.getUTCFullYear() * 12 + date.getUTCMonth()
}

function scheduledAmountForMonth(schedules, referenceMonth) {
  return schedules.reduce((total, schedule) => {
    const start = schedule.startDate ? monthKey(`${schedule.startDate}T00:00:00Z`) : -Infinity
    const end = schedule.endDate ? monthKey(`${schedule.endDate}T00:00:00Z`) : Infinity
    return referenceMonth >= start && referenceMonth <= end ? total + schedule.amount : total
  }, 0)
}

function validateSchedules(schedules) {
  if (!Array.isArray(schedules)) throw new TypeError('As contribuições programadas precisam formar uma lista.')
  for (const schedule of schedules) {
    // Negative amounts are valid: a one-off liquidity shock (e.g. buying a
    // house) reduces projected assets at its month instead of adding to them.
    if (!Number.isFinite(schedule.amount)) {
      throw new RangeError('Cada contribuição programada precisa ter um valor válido.')
    }
  }
}

function scheduledBuckets(input, schedules) {
  const groups = new Map()
  for (const schedule of schedules) {
    const id = schedule.investmentId || null
    const investment = id ? input.investments?.find(item => item.id === id && item.assetClass === 'pension') : null
    if (id && !investment) throw new TypeError('Investimento de destino da contribuição previdenciária não encontrado.')
    if (!groups.has(id)) groups.set(id, { investmentId: id, investment, schedules: [], assets: 0, principal: 0 })
    groups.get(id).schedules.push(schedule)
  }
  return [...groups.values()]
}

function accrueScheduledBuckets(buckets, input, referenceMonth) {
  const year = Math.floor(referenceMonth / 12)
  for (const bucket of buckets) {
    const rate = monthlyRate(bucket.investment ? resolveInvestmentRealReturn(bucket.investment, input, year) : input.annualRealReturn)
    const amount = scheduledAmountForMonth(bucket.schedules, referenceMonth)
    bucket.assets = bucket.assets * (1 + rate) + amount
    bucket.principal += amount
  }
}

export function scheduledContributionBalances(input, schedules, months, asOfDate = new Date()) {
  validateSchedules(schedules)
  const buckets = scheduledBuckets(input, schedules)
  const start = monthKey(asOfDate)
  for (let month = 0; month < months; month++) accrueScheduledBuckets(buckets, input, start + month)
  return buckets.map(({ investmentId, assets, principal }) => ({ investmentId, assets, principal }))
}

function monthlyRate(annualRealReturn) {
  return Math.expm1(Math.log1p(annualRealReturn) / 12)
}

// The plan contribution is authoritative. Registered amounts define its mix.
export function retirementInvestmentAllocations(input) {
  const investments = Array.isArray(input.investments) && input.investments.length
    ? input.investments
    : [{ amount: input.currentAssets, monthlyContribution: input.monthlyContribution, returnType: 'default' }]
  const total = investments.reduce((sum, item) => sum + (item.monthlyContribution || 0), 0)
  const allocations = investments.map(item => ({
    ...item,
    monthlyContribution: total > 0 ? input.monthlyContribution * (item.monthlyContribution || 0) / total : 0
  }))
  if (total === 0 && input.monthlyContribution > 0) allocations.push({ amount: 0, monthlyContribution: input.monthlyContribution, returnType: 'default', liquidity: 'unknown' })
  return allocations
}

export function retirementInvestmentBalances(input, months, asOfDate = new Date()) {
  return retirementInvestmentAllocations(input).map(item => {
    const factors = investmentAccumulationFactors(item, input, months, asOfDate)
    return { investment: item, assets: item.amount * factors.growth + item.monthlyContribution * factors.contribution }
  })
}

function investmentBuckets(input) {
  if (!Array.isArray(input.investments) || input.investments.length === 0) {
    return [{ amount: input.currentAssets, annualRealReturn: input.annualRealReturn }]
  }
  return input.investments.map((investment) => ({
    investment,
    amount: investment.amount,
    monthlyContribution: investment.monthlyContribution || 0,
    annualRealReturn: resolveInvestmentRealReturn(investment, input)
  }))
}

function currentAssets(input) {
  return investmentBuckets(input).reduce((total, investment) => total + investment.amount, 0)
}

function currentAssetsAtMonth(input, months, asOfDate) {
  return investmentBuckets(input).reduce((total, investment) => {
    const factors = investmentAccumulationFactors(investment.investment, input, months, asOfDate)
    return total + investment.amount * factors.growth
  }, 0)
}

function contributionMix(input) {
  const buckets = investmentBuckets(input)
  const registeredTotal = buckets.reduce((total, investment) => total + (investment.monthlyContribution || 0), 0)
  if (!Array.isArray(input.investments) || input.investments.length === 0 || registeredTotal === 0) {
    return [{ share: 1, annualRealReturn: input.annualRealReturn }]
  }
  return buckets
    .filter((investment) => investment.monthlyContribution > 0)
    .map((investment) => ({
      investment: investment.investment,
      share: investment.monthlyContribution / registeredTotal,
      annualRealReturn: investment.annualRealReturn
    }))
}

function blendedContributionFactor(input, months, asOfDate) {
  return contributionMix(input).reduce((total, investment) => {
    return total + investment.share * investmentAccumulationFactors(investment.investment, input, months, asOfDate).contribution
  }, 0)
}

function validateInvestments(input) {
  if (input.investments === undefined) return
  if (!Array.isArray(input.investments)) throw new TypeError('Os investimentos precisam formar uma lista.')
  for (const investment of input.investments) {
    validateAnnualRealReturns(investment.annualRealReturns)
    if (!Number.isFinite(investment.amount) || investment.amount < 0) {
      throw new RangeError('Cada investimento precisa ter um saldo válido.')
    }
    if (investment.monthlyContribution !== undefined
      && (!Number.isFinite(investment.monthlyContribution) || investment.monthlyContribution < 0)) {
      throw new RangeError('Cada investimento precisa ter um aporte mensal válido.')
    }
    const realReturn = resolveInvestmentRealReturn(investment, input)
    if (!Number.isFinite(realReturn) || realReturn <= -1 || realReturn > 1) {
      throw new RangeError('O rendimento real do investimento deve estar entre -100% e 100%.')
    }
  }
}

export function retirementMonths(input, asOfDate = new Date()) {
  if (!input.retirementMonth) return Math.round((input.retirementAge - input.currentAge) * 12)
  if (!/^(20|21)\d{2}-(0[1-9]|1[0-2])$/.test(input.retirementMonth)) throw new RangeError('Mês de aposentadoria inválido.')
  return Math.max(0, Math.min(1200, monthKey(`${input.retirementMonth}-01T00:00:00Z`) - monthKey(asOfDate)))
}

export function spouseRetirementMonths(input, asOfDate = new Date()) {
  if (!input.spouseEnabled) return null
  if (input.spouseRetirementMonth) {
    if (!/^(20|21)\d{2}-(0[1-9]|1[0-2])$/.test(input.spouseRetirementMonth)) throw new RangeError('Mês de aposentadoria do cônjuge inválido.')
    return Math.max(0, Math.min(1200, monthKey(`${input.spouseRetirementMonth}-01T00:00:00Z`) - monthKey(asOfDate)))
  }
  if (!Number.isFinite(input.spouseCurrentAge) || !Number.isFinite(input.spouseRetirementAge)) return null
  return Math.round((input.spouseRetirementAge - input.spouseCurrentAge) * 12)
}

function householdBenefitAtRetirement(input, months, asOfDate) {
  const spouseMonths = spouseRetirementMonths(input, asOfDate)
  const spouseMonthlyBenefit = input.spouseEnabled && spouseMonths !== null && spouseMonths <= months
    ? (input.spouseExpectedMonthlyBenefit || 0)
    : 0
  return {
    spouseMonths,
    spouseMonthlyBenefit,
    householdExpectedMonthlyBenefit: input.expectedMonthlyBenefit + spouseMonthlyBenefit
  }
}

export function projectRetirement(input, asOfDate = new Date()) {
  validateProjectionInput(input)
  validateInvestments(input)

  const months = retirementMonths(input, asOfDate)
  const defaultMonthlyRate = monthlyRate(input.annualRealReturn)
  const contributionFactor = blendedContributionFactor(input, months, asOfDate)
  const futureCurrentAssets = currentAssetsAtMonth(input, months, asOfDate)
  const futureContributions = input.monthlyContribution * contributionFactor
  const projectedAssets = futureCurrentAssets + futureContributions
  const { spouseMonths, spouseMonthlyBenefit, householdExpectedMonthlyBenefit } =
    householdBenefitAtRetirement(input, months, asOfDate)
  // B2: present value of the monthly gap until the horizon, with the spouse benefit from its start.
  const target = retirementTarget(input, { months, spouseMonths, asOfDate })
  const targetAssets = target.targetAssets
  const projectedInvestmentIncome = incomeFromAssets(target, projectedAssets)
  const projectedMonthlyIncome =
    householdExpectedMonthlyBenefit + projectedInvestmentIncome
  const monthlyIncomeGap = input.targetMonthlyIncome - projectedMonthlyIncome
  const missingAssetsAfterCurrentGrowth = Math.max(
    targetAssets - futureCurrentAssets,
    0
  )
  const requiredMonthlyContribution =
    contributionFactor === 0 ? 0 : missingAssetsAfterCurrentGrowth / contributionFactor

  return {
    months,
    noTimeRemaining: months === 0,
    monthlyRate: defaultMonthlyRate,
    currentAssets: currentAssets(input),
    futureCurrentAssets,
    futureContributions,
    projectedAssets,
    targetAssets,
    projectedInvestmentIncome,
    projectedMonthlyIncome,
    monthlyIncomeGap,
    requiredMonthlyContribution,
    spouseMonths,
    spouseMonthlyBenefit,
    householdExpectedMonthlyBenefit,
    target,
    progress: targetAssets === 0 ? 1 : projectedAssets / targetAssets,
    goalReached: projectedAssets >= targetAssets
  }
}

export function projectRetirementWithSchedules(input, schedules = [], asOfDate = new Date()) {
  validateProjectionInput(input)
  validateSchedules(schedules)
  const base = projectRetirement(input, asOfDate)
  const startMonth = monthKey(asOfDate)
  const scheduledBalances = scheduledContributionBalances(input, schedules, base.months, asOfDate)
  const scheduledContributionFutureValue = scheduledBalances.reduce((sum, item) => sum + item.assets, 0)
  const scheduledContributionTotal = scheduledBalances.reduce((sum, item) => sum + item.principal, 0)

  const contributionFactor = blendedContributionFactor(input, base.months, asOfDate)
  const futureBaseContributions = input.monthlyContribution * contributionFactor
  const projectedAssets = base.futureCurrentAssets + futureBaseContributions + scheduledContributionFutureValue
  const missingAssets = Math.max(base.targetAssets - base.futureCurrentAssets - scheduledContributionFutureValue, 0)
  const requiredMonthlyContribution = contributionFactor === 0 ? 0 : missingAssets / contributionFactor
  const projectedInvestmentIncome = incomeFromAssets(base.target, projectedAssets)
  const projectedMonthlyIncome = base.householdExpectedMonthlyBenefit + projectedInvestmentIncome

  return {
    ...base,
    projectedAssets,
    projectedInvestmentIncome,
    projectedMonthlyIncome,
    monthlyIncomeGap: input.targetMonthlyIncome - projectedMonthlyIncome,
    requiredMonthlyContribution,
    progress: base.targetAssets === 0 ? 1 : projectedAssets / base.targetAssets,
    goalReached: projectedAssets >= base.targetAssets,
    scheduledContributionFutureValue,
    scheduledContributionTotal,
    currentScheduledMonthlyContribution: scheduledAmountForMonth(schedules, startMonth)
  }
}

export function projectAssetSeries(input, requestedYears, asOfDate = new Date()) {
  validateProjectionInput(input)
  validateInvestments(input)
  const monthsTotal = Math.min(retirementMonths(input, asOfDate), Math.max(0, Math.round((requestedYears ?? 100) * 12)))
  const points = [0]
  for (let month = 12; month < monthsTotal; month += 12) points.push(month)
  if (monthsTotal > 0) points.push(monthsTotal)
  const defaultMonthlyRate = monthlyRate(input.annualRealReturn)

  return points.map(months => {
    const year = months / 12
    const contributionFactor = blendedContributionFactor(input, months, asOfDate)
    return {
      year,
      age: input.currentAge + year,
      assets: currentAssetsAtMonth(input, months, asOfDate) + input.monthlyContribution * contributionFactor
    }
  })
}

export function projectAssetSeriesDetailed(input, requestedYears, asOfDate = new Date()) {
  return projectAssetSeries(input, requestedYears, asOfDate).map((point) => {
    const contributedCapital = currentAssets(input) + input.monthlyContribution * point.year * 12
    return {
      ...point,
      contributedCapital,
      investmentGrowth: point.assets - contributedCapital
    }
  })
}

export function projectAssetSeriesWithSchedules(input, schedules = [], requestedYears, asOfDate = new Date()) {
  validateProjectionInput(input)
  validateInvestments(input)
  validateSchedules(schedules)
  const monthsTotal = Math.min(retirementMonths(input, asOfDate), Math.max(0, Math.round((requestedYears ?? 100) * 12)))
  const startMonth = monthKey(asOfDate)
  const buckets = investmentBuckets(input).map((investment) => ({
    investment: investment.investment,
    assets: investment.amount,
    rate: monthlyRate(investment.annualRealReturn)
  }))
  const contributionBuckets = contributionMix(input).map((investment) => ({
    investment: investment.investment,
    monthlyContribution: input.monthlyContribution * investment.share,
    assets: 0,
    rate: monthlyRate(investment.annualRealReturn)
  }))
  const scheduled = scheduledBuckets(input, schedules)
  let assets = currentAssets(input)
  let contributedCapital = assets
  let scheduledContributionTotal = 0
  const series = [{
    year: 0,
    age: input.currentAge,
    assets,
    contributedCapital,
    scheduledContributionTotal,
    investmentGrowth: 0
  }]

  for (let month = 0; month < monthsTotal; month += 1) {
    const scheduledAmount = scheduledAmountForMonth(schedules, startMonth + month)
    const year = Math.floor((startMonth + month) / 12)
    for (const bucket of buckets) bucket.assets *= 1 + monthlyRate(resolveInvestmentRealReturn(bucket.investment, input, year))
    for (const bucket of contributionBuckets) {
      bucket.assets = bucket.assets * (1 + monthlyRate(resolveInvestmentRealReturn(bucket.investment, input, year))) + bucket.monthlyContribution
    }
    accrueScheduledBuckets(scheduled, input, startMonth + month)
    assets = buckets.reduce((total, bucket) => total + bucket.assets, 0)
      + contributionBuckets.reduce((total, bucket) => total + bucket.assets, 0)
      + scheduled.reduce((sum, bucket) => sum + bucket.assets, 0)
    contributedCapital += input.monthlyContribution + scheduledAmount
    scheduledContributionTotal += scheduledAmount
    if ((month + 1) % 12 === 0 || month + 1 === monthsTotal) {
      const year = (month + 1) / 12
      series.push({
        year,
        age: input.currentAge + year,
        assets,
        contributedCapital,
        scheduledContributionTotal,
        investmentGrowth: assets - contributedCapital
      })
    }
  }
  return series
}

export function yearsUntilGoal(input, maximumYears = 60) {
  validateProjectionInput(input)

  const validMaximum = Math.min(maximumYears, 100 - input.currentAge)

  for (let years = 1; years <= validMaximum; years += 1) {
    const result = projectRetirement({
      ...input,
      retirementMonth: null,
      retirementAge: input.currentAge + years
    })
    if (result.goalReached) return years
  }

  return null
}
