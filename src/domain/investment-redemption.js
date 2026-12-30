import { currencies } from '../shared/currencies.js'
import { convertCurrency } from '../shared/exchange-rates.js'
import { isStatementBankAccount, periodFlow, recordBalanceSnapshot, sanitizeBalanceHistory } from './calculated-return.js'
import { investmentBalanceCurrency, investmentNativeAmount, investmentNativeContribution, round2, syncInvestmentCurrencies } from './investment-currency.js'
import { investmentLimit } from './statement-investment-movements.js'

// A redemption moves money between two places of the same owner: the investment
// loses the gross amount and the destination gains what was received. The
// difference is tax or fees. It is never income, expense or yield.
// See docs/product/resgate-de-investimento.md.
export const newRedemptionAccount = 'new'
export const outsideRedemption = 'out'
export const closedInvestmentLimit = 60

const classes = new Set(['fixed-income', 'equity', 'fund', 'pension', 'cash', 'other'])
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
const brDate = value => value.split('-').reverse().join('/')

// Fully redeemed investments, kept only for the history of the portfolio.
export function sanitizeClosedInvestments(rows, active = []) {
  if (!Array.isArray(rows)) return []
  const activeIds = new Set(active.map(item => item.id))
  const unique = new Map()
  for (const row of rows) {
    const name = typeof row?.name === 'string' ? row.name.trim().slice(0, 60) : ''
    const closedAmount = Number(row?.closedAmount)
    if (!name || typeof row.id !== 'string' || !/^[a-zA-Z0-9:_-]{1,80}$/.test(row.id) || activeIds.has(row.id) || !validDate(row.closedAt) || !currencies[row.currency] || !Number.isFinite(closedAmount) || closedAmount < 0 || closedAmount > 1e9) continue
    unique.set(row.id, {
      id: row.id, name, currency: row.currency, closedAt: row.closedAt,
      assetClass: classes.has(row.assetClass) ? row.assetClass : 'other',
      closedAmount: round2(closedAmount),
      amount: 0,
      ...(typeof row.destination === 'string' && row.destination.trim() ? { destination: row.destination.trim().slice(0, 60) } : {}),
      balanceHistory: sanitizeBalanceHistory(row.balanceHistory)
    })
  }
  return [...unique.values()].slice(-closedInvestmentLimit)
}

// The destination balance informed on or after the redemption may already
// include the money. Only the person knows.
export function needsIncludedAnswer(destination, date) {
  return Boolean(destination && validDate(destination.balanceAsOf) && validDate(date) && destination.balanceAsOf >= date)
}

function withBalance(investment, value, date, planCurrency) {
  const currency = investmentBalanceCurrency(investment, planCurrency)
  return {
    ...investment,
    nativeAmount: value,
    ...(currency === planCurrency ? { amount: value } : {}),
    balanceAsOf: date,
    // The new balance is the base for movements imported later.
    movementBase: { amount: value, date, result: value, asOf: date }
  }
}

// Records the balance point with the money moved. `transfer` is stored apart,
// so typing the balance again on the same day does not lose it.
function withTransfer(investment, previous, transfer, options) {
  const date = investment.balanceAsOf
  let history = sanitizeBalanceHistory(previous.balanceHistory)
  if (!history.length && validDate(previous.balanceAsOf) && previous.balanceAsOf < date) history = [{ date: previous.balanceAsOf, amount: round2(investmentNativeAmount(previous, options.currency)), flow: 0 }]
  const same = history.find(row => row.date === date)
  history = [...history.filter(row => row.date !== date), { date, amount: 0, flow: 0, transfer: round2((same?.transfer || 0) + transfer) }]
  return { ...investment, balanceHistory: recordBalanceSnapshot({ ...investment, balanceHistory: history }, null, options) }
}

// An application the latest statement no longer lists, confirmed as closed. The
// whole balance left on that date: linked redemptions explain it, the rest is
// money out, never a loss. Its destination is the account of the statement.
export function closeInvestment(investment, date, { currency, exchangeRates, items = [] } = {}) {
  if (items.some(item => item.pensionInvestmentId === investment.id)) throw new TypeError(`Desvincule as contribuições previdenciárias de ${investment.name} antes de encerrar.`)
  if (!validDate(date) || (investment.balanceAsOf && date < investment.balanceAsOf)) throw new RangeError(`O saldo de ${investment.name} é mais recente que o extrato.`)
  const amount = round2(investmentNativeAmount(investment, currency))
  const options = { items, currency, exchangeRates }
  const since = sanitizeBalanceHistory(investment.balanceHistory).filter(row => row.date < date).at(-1)?.date || investment.balanceAsOf
  const linked = since && items.some(item => item.statementInternalTransfer && item.statementInvestmentId === investment.id && item.startDate > since && item.startDate <= date)
  const out = linked ? -periodFlow(investment, items, since, date, { currency, exchangeRates }).flow : 0
  const left = out >= amount * 0.95 ? 0 : round2(amount - Math.max(0, out))
  const { balanceHistory } = withTransfer(withBalance(investment, 0, date, currency), investment, -left, { ...options, ignoreContribution: true })
  return { id: investment.id, name: investment.name, assetClass: investment.assetClass, currency: investmentBalanceCurrency(investment, currency), closedAt: date, closedAmount: amount, amount: 0, balanceHistory }
}

/**
 * Pure. Returns the next investments and closed list, plus what changed.
 * input: id, amount (gross, investment currency), balance (on the day, optional),
 * date, destination (id | 'new' | 'out'), accountName, received (destination
 * currency), included ('yes' | 'no'), contribution ('stop' | 'move').
 */
export function redeemInvestment(plan, input, { currency, exchangeRates, items = [], today = new Date().toISOString().slice(0, 10), createId = () => globalThis.crypto.randomUUID() } = {}) {
  const investments = plan.investments || []
  const source = investments.find(item => item.id === input.id)
  if (!source) throw new TypeError('Investimento não encontrado.')
  const { date } = input
  if (!validDate(date)) throw new TypeError('Informe a data do resgate.')
  if (date > today) throw new RangeError('Use a data em que o resgate aconteceu, até hoje.')
  if (validDate(source.balanceAsOf) && date < source.balanceAsOf) throw new RangeError(`O saldo deste investimento é de ${brDate(source.balanceAsOf)}. Um resgate anterior já deveria estar nele. Use essa data ou uma posterior.`)
  const sourceCurrency = investmentBalanceCurrency(source, currency)
  const before = round2(investmentNativeAmount(source, currency))
  const balance = input.balance === undefined ? before : round2(Number(input.balance))
  const amount = round2(Number(input.amount))
  if (!Number.isFinite(balance) || balance < 0 || balance > 1e9) throw new RangeError('Informe o saldo do investimento no dia do resgate.')
  if (!Number.isFinite(amount) || amount <= 0) throw new RangeError('Informe um valor de resgate maior que zero.')
  if (amount > balance) throw new RangeError('O resgate é maior que o saldo. Se o investimento rendeu, atualize o saldo no dia do resgate.')
  const remaining = round2(balance - amount)
  const closes = remaining === 0
  if (closes && items.some(item => item.pensionInvestmentId === source.id)) throw new TypeError('Desvincule as contribuições previdenciárias deste investimento antes de resgatar tudo.')

  const outside = input.destination === outsideRedemption
  const isNew = input.destination === newRedemptionAccount
  const destination = outside || isNew ? null : investments.find(item => item.id === input.destination)
  if (!outside && !isNew && (!destination || destination.id === source.id)) throw new TypeError('Escolha para onde foi o dinheiro.')
  const destinationCurrency = destination ? investmentBalanceCurrency(destination, currency) : sourceCurrency
  const converted = round2(convertCurrency(amount, sourceCurrency, destinationCurrency, exchangeRates))
  const received = outside ? 0 : input.received === undefined ? converted : round2(Number(input.received))
  if (!outside && (!Number.isFinite(received) || received <= 0 || received > 1e9)) throw new RangeError('Informe quanto caiu no destino.')
  if (!outside && destinationCurrency === sourceCurrency && received > amount) throw new RangeError('O valor recebido não pode ser maior que o valor resgatado.')
  const askIncluded = needsIncludedAnswer(destination, date)
  if (askIncluded && !['yes', 'no'].includes(input.included)) throw new TypeError(`Informe se o saldo de ${destination.name} já inclui este dinheiro.`)
  const included = askIncluded && input.included === 'yes'

  const options = { items, currency, exchangeRates }
  const reduced = withTransfer(withBalance(source, remaining, date, currency), source, -amount, options)
  let next = investments.map(item => item.id === source.id ? reduced : item)
  let target = null
  if (isNew) {
    const name = String(input.accountName || '').trim().slice(0, 60)
    if (!name) throw new TypeError('Dê um nome para a nova conta.')
    target = withTransfer(withBalance({ id: createId(), name, assetClass: 'cash', liquidity: 'available', amount: 0, monthlyContribution: 0, returnType: 'default', returnValue: null, indexAnnualRate: null, currency: sourceCurrency, balanceSource: 'manual' }, received, date, currency), {}, received, options)
    next.push(target)
  } else if (destination && !included) {
    const value = round2(investmentNativeAmount(destination, currency) + received)
    const later = askIncluded ? destination.balanceAsOf : date
    // The destination balance was not measured now: no estimated contribution enters its flow.
    target = withTransfer(withBalance(destination, value, later, currency), destination, received, { ...options, items: items.filter(item => item.pensionInvestmentId !== destination.id), ignoreContribution: true })
  } else if (destination) {
    // Already in the balance: only tells the history that it was money in, not yield.
    const history = sanitizeBalanceHistory(destination.balanceHistory)
    const index = history.findIndex(row => row.date >= date)
    target = index > 0 && !isStatementBankAccount(destination)
      ? { ...destination, balanceHistory: history.map((row, position) => position === index ? { ...row, flow: round2(row.flow + received), transfer: round2((row.transfer || 0) + received) } : row) }
      : destination
  }
  const contribution = closes ? investmentNativeContribution(source, currency) || 0 : 0
  const moves = contribution > 0 && input.contribution === 'move' && Boolean(target)
  if (moves) {
    const total = round2((investmentNativeContribution(target, currency) || 0) + convertCurrency(contribution, sourceCurrency, destinationCurrency, exchangeRates))
    target = { ...target, nativeMonthlyContribution: total, ...(destinationCurrency === currency ? { monthlyContribution: total } : {}) }
  }
  if (target) next = next.map(item => item.id === target.id ? target : item)
  let closed = plan.closedInvestments || []
  if (closes) {
    next = next.filter(item => item.id !== source.id)
    closed = sanitizeClosedInvestments([...closed.filter(item => item.id !== source.id), { id: source.id, name: source.name, assetClass: source.assetClass, currency: sourceCurrency, closedAt: date, closedAmount: amount, amount: 0, destination: target?.name, balanceHistory: reduced.balanceHistory }], next)
  }
  if (next.length > investmentLimit) throw new RangeError(`A Carteira aceita até ${investmentLimit} investimentos. Escolha uma conta existente.`)
  next = syncInvestmentCurrencies(next, currency, exchangeRates)
  const total = rows => round2(rows.reduce((sum, item) => sum + item.amount, 0))
  const cost = outside ? 0 : round2(Math.max(0, amount - convertCurrency(received, destinationCurrency, sourceCurrency, exchangeRates)))
  return {
    investments: next,
    closedInvestments: closed,
    summary: {
      name: source.name, currency: sourceCurrency, amount, before, balance, remaining, closes, date, outside, included, cost,
      destination: target ? { id: target.id, name: target.name, currency: destinationCurrency, received, before: destination ? round2(investmentNativeAmount(destination, currency)) : 0, after: round2(investmentNativeAmount(next.find(item => item.id === target.id), currency)) } : null,
      totalBefore: total(investments), totalAfter: total(next),
      contribution: contribution ? (moves ? 'moved' : 'stopped') : null
    }
  }
}
