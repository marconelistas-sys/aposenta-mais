// Rates are percentages. The approximation and exact model assume constant rates,
// no cash flows, fees or taxes. APR is nominal with the stated compounding period.
export function doublingTime(rate, periods = 1) {
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(periods) || periods < 1) return null
  return Math.log(2) / (periods * Math.log1p(rate / 100 / periods))
}
export function ruleOf72(rate) {
  return Number.isFinite(rate) && rate > 0 ? 72 / rate : null
}
export function requiredAnnualReturn(years) {
  if (!Number.isFinite(years) || years <= 0) return null
  const rate = Math.expm1(Math.log(2) / years) * 100
  return Number.isFinite(rate) ? rate : null
}
export function realAnnualReturn(nominal, inflation) {
  if (![nominal, inflation].every(Number.isFinite) || nominal <= -100 || inflation <= -100) return null
  return ((1 + nominal / 100) / (1 + inflation / 100) - 1) * 100
}
