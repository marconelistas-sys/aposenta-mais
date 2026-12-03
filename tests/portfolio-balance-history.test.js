import test from 'node:test'
import assert from 'node:assert/strict'
import { portfolioBalanceHistory } from '../src/domain/portfolio-balance-history.js'
import { balanceInvestedLine } from '../src/features/report/report-charts.js'

const rates = { base: 'CHF', rates: { CHF: 1, EUR: 1, BRL: 0.2, USD: 1 } }
const options = { currency: 'BRL', exchangeRates: rates }
const a = { id: 'a', name: 'A', currency: 'BRL', balanceHistory: [{ date: '2025-01-01', amount: 1000 }, { date: '2025-07-01', amount: 1100, flow: 0 }, { date: '2026-01-01', amount: 1300, flow: 100 }] }
const b = { id: 'b', name: 'B', currency: 'BRL', balanceHistory: [{ date: '2025-07-01', amount: 500 }, { date: '2026-01-01', amount: 540, flow: 0 }] }

test('sums balances and invested by date, holding the last balance of each investment', () => {
  const view = portfolioBalanceHistory([a, b], options)
  assert.equal(view.available, true)
  assert.equal(view.count, 2)
  assert.deepEqual(view.series.map(point => [point.date, point.balance, point.invested]), [
    ['2025-01-01', 1000, 1000],
    ['2025-07-01', 1600, 1500],
    ['2026-01-01', 1840, 1600]
  ])
})

test('an investment entering later raises balance and invested together, so the gap stays the yield', () => {
  const view = portfolioBalanceHistory([a, b], options)
  const gap = point => point.balance - point.invested
  assert.equal(gap(view.series[1]), 100)
  assert.equal(gap(view.series[2]), 240)
})

test('needs balances on two dates; one balance is enough for an investment to enter', () => {
  assert.equal(portfolioBalanceHistory([], options).available, false)
  assert.equal(portfolioBalanceHistory([{ ...a, balanceHistory: [a.balanceHistory[0]] }], options).available, false)
  assert.equal(portfolioBalanceHistory([{ ...b, balanceHistory: [b.balanceHistory[0]] }, a], options).count, 2)
})

test('the last point is the current Carteira total; an unmeasured change is money in or out', () => {
  // A: current balance derived from movements (1500) after its last measured balance (1300).
  // C: only a current balance, no history. D: no date at all, enters on the latest date.
  const withNow = { ...a, amount: 1500, balanceAsOf: '2026-03-01' }
  const c = { id: 'c', name: 'C', currency: 'BRL', amount: 200, balanceAsOf: '2025-07-01' }
  const d = { id: 'd', name: 'D', currency: 'BRL', amount: 50 }
  const view = portfolioBalanceHistory([withNow, c, d], options)
  assert.deepEqual(view.series.map(point => [point.date, point.balance, point.invested]), [
    ['2025-01-01', 1000, 1000],
    ['2025-07-01', 1300, 1200],
    ['2026-01-01', 1500, 1300],
    ['2026-03-01', 1750, 1550]
  ])
  assert.equal(view.unmeasured, true)
  assert.equal(view.series.at(-1).balance, 1500 + 200 + 50)
  // As one history: entries and unmeasured changes are flows, never yield.
  assert.deepEqual(view.rows.map(row => row.flow), [0, 200, 100, 250])
})

test('the realized return of the portfolio chains the periods of the summed history', () => {
  const year = { id: 'y', name: 'Y', currency: 'BRL', balanceHistory: [{ date: '2025-01-01', amount: 1000 }, { date: '2026-01-01', amount: 1100, flow: 0 }] }
  const realized = portfolioBalanceHistory([year], options).realized
  assert.equal(realized.status, 'ok')
  assert.ok(Math.abs(realized.nominal - 0.1) < 1e-9)
  // A bank account entering later and moving with salaries adds no yield.
  const account = { id: 'k', name: 'Conta', currency: 'BRL', assetClass: 'cash', statementAccount: 'Inter:1', balanceHistory: [{ date: '2025-07-01', amount: 500 }, { date: '2026-01-01', amount: 900, flow: 400 }] }
  const both = portfolioBalanceHistory([year, account], options).realized
  // Second half: (2000 - 1500 - 400) / (1500 + 200). The account dilutes, it never adds.
  assert.ok(Math.abs(both.nominal - 100 / 1700) < 1e-9)
})

test('foreign balances convert at today rate in every date and are listed', () => {
  const chf = { id: 'c', name: 'C', currency: 'CHF', balanceHistory: [{ date: '2025-01-01', amount: 100 }, { date: '2026-01-01', amount: 110, flow: 0 }] }
  const view = portfolioBalanceHistory([chf], options)
  // With these rates 100 CHF is 20 BRL, the same factor on both dates.
  assert.deepEqual(view.series.map(point => point.balance), [20, 22])
  assert.deepEqual(view.foreign, ['CHF'])
})

test('estimated flow is reported', () => {
  const estimated = { ...a, balanceHistory: [{ date: '2025-01-01', amount: 1000 }, { date: '2026-01-01', amount: 1200, flow: 100, estimated: true }] }
  assert.equal(portfolioBalanceHistory([estimated], options).estimated, true)
  assert.equal(portfolioBalanceHistory([a], options).estimated, false)
})

test('the report chart draws two paths, labels both lines and has an accessible name', () => {
  const view = portfolioBalanceHistory([a, b], options)
  const svg = balanceInvestedLine({ series: view.series, currency: 'BRL', label: 'Saldo e aportado' })
  assert.match(svg, /role="img" aria-label="Saldo e aportado"/)
  assert.equal((svg.match(/<path class="report-svg-line/g) || []).length, 2)
  assert.match(svg, />Saldo</)
  assert.match(svg, />Aportado</)
})

const monthly = (from, count, day = '01') => Array.from({ length: count }, (_, index) => {
  const date = new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1 + index, Number(day)))
  return { date: date.toISOString().slice(0, 10), amount: 1000 + index * 10, flow: 0 }
})

test('period: last N calendar months, inclusive, restarting the amount invested', async () => {
  const { windowBalanceRows } = await import('../src/domain/portfolio-balance-history.js')
  const rows = [{ date: '2024-11-30', amount: 900, flow: 0 }, { date: '2026-08-30', amount: 1000, flow: 50, entry: 50, estimated: true }, { date: '2026-10-15', amount: 1100, flow: 20 }, { date: '2026-11-30', amount: 1200, flow: 0 }]
  // Three months before 30/11 is 30/08, on the edge and kept.
  assert.deepEqual(windowBalanceRows(rows, 3), [{ date: '2026-08-30', amount: 1000, flow: 0 }, rows[2], rows[3]])
  assert.deepEqual(windowBalanceRows(rows, 1).map(row => row.date), ['2026-11-30'])
  assert.deepEqual(windowBalanceRows(rows, 2).map(row => [row.date, row.flow]), [['2026-10-15', 0], ['2026-11-30', 0]])
  // 31 May minus 3 months is 28 February, the last day of that month.
  assert.deepEqual(windowBalanceRows([{ date: '2026-02-27', amount: 1, flow: 0 }, { date: '2026-02-28', amount: 2, flow: 0 }, { date: '2026-05-31', amount: 3, flow: 0 }], 3).map(row => row.date), ['2026-02-28', '2026-05-31'])
  assert.equal(windowBalanceRows(rows, 24), rows)
  for (const months of [0, -1, 2.5, null, undefined, 'x']) assert.equal(windowBalanceRows(rows, months), rows)
  assert.deepEqual(windowBalanceRows([], 3), [])
})

test('period: the slider goes from the shortest period with two dates to the whole history', async () => {
  const { portfolioWindowRange, defaultPortfolioMonths } = await import('../src/domain/portfolio-balance-history.js')
  assert.equal(defaultPortfolioMonths, 3)
  assert.deepEqual(portfolioWindowRange(monthly('2023-12', 36)), { min: 1, max: 35 })
  assert.deepEqual(portfolioWindowRange([{ date: '2023-12-28', amount: 1, flow: 0 }, { date: '2026-09-20', amount: 2, flow: 0 }, { date: '2026-11-28', amount: 3, flow: 0 }]), { min: 3, max: 35 })
  // Two dates, or every date inside the shortest period: nothing to choose.
  assert.equal(portfolioWindowRange(monthly('2025-01', 2)), null)
  assert.equal(portfolioWindowRange([{ date: '2026-11-01', amount: 1, flow: 0 }, { date: '2026-11-10', amount: 2, flow: 0 }, { date: '2026-11-20', amount: 3, flow: 0 }]), null)
})

test('the summed realized return uses every date, not the 36 points kept per investment', () => {
  const c = { id: 'c', name: 'C', currency: 'BRL', balanceHistory: monthly('2024-12', 24, '01') }
  const d = { id: 'd', name: 'D', currency: 'BRL', balanceHistory: monthly('2024-12', 24, '15') }
  const view = portfolioBalanceHistory([c, d], options)
  assert.equal(view.rows.length, 48)
  assert.equal(view.realized.from, '2024-12-01')
})
