import { convertCurrency } from '../shared/exchange-rates.js'
import { investmentBalanceCurrency, investmentNativeAmount, round2 } from './investment-currency.js'
import { calculatedReturn, sanitizeBalanceHistory } from './calculated-return.js'

// Saldo x aportado da carteira inteira, para a Carteira e o Panorama. Soma, em
// cada data em que algum investimento informou saldo, o último saldo e o valor
// aportado de cada investimento. Um investimento entra no seu primeiro saldo
// (basta um), e nessa entrada saldo e aportado sobem juntos, então a distância
// entre as duas linhas continua sendo rendimento. O último ponto de cada
// investimento é o saldo atual, para o gráfico terminar no total da Carteira:
// uma diferença que nenhum saldo mediu (saldo derivado de aplicações e resgates)
// conta como entrada ou saída, nunca como rendimento. Sem data, o investimento
// entra na data mais recente. Valores em moeda estrangeira são convertidos pelo
// câmbio de hoje, em todas as datas: é uma escolha do dono, e a variação
// cambial fica fora do rendimento. O rendimento realizado da carteira é o mesmo
// cálculo de cada investimento (Dietz modificado encadeado) sobre a soma.
// Ver docs/product/avaliacao-ux-grafico-saldo.md e docs/product/evolucao-carteira.md.

const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))

function trackOf(investment, currency) {
  const rows = sanitizeBalanceHistory(investment?.balanceHistory).map(row => ({ ...row }))
  // Only investments that state a current balance close their track with it.
  const stated = investment && investment.amount !== undefined && investment.amount !== null && Number.isFinite(Number(investment.amount))
  const now = stated ? round2(investmentNativeAmount(investment, currency)) : null
  const date = validDate(investment?.balanceAsOf) ? investment.balanceAsOf : null
  const last = rows.at(-1)
  let unmeasured = false
  if (now !== null && last && now !== last.amount) {
    unmeasured = true
    if (date && date > last.date) rows.push({ date, amount: now, flow: round2(now - last.amount) })
    else { last.flow = round2(last.flow + now - last.amount); last.amount = now }
  }
  if (!rows.length && now > 0) rows.push({ date, amount: now, flow: 0 })
  return rows.length ? { name: investment.name, currency: investmentBalanceCurrency(investment, currency), rows, unmeasured } : null
}

export function portfolioBalanceHistory(investments = [], { currency, exchangeRates } = {}) {
  const tracks = investments.map(investment => trackOf(investment, currency)).filter(Boolean)
  const latest = tracks.flatMap(track => track.rows.map(row => row.date)).filter(Boolean).sort().at(-1)
  for (const track of tracks) if (!track.rows[0].date) track.rows[0].date = latest
  const dated = tracks.filter(track => track.rows[0].date)
  for (const track of dated) {
    let invested = 0
    track.rows = track.rows.map((row, index) => {
      invested += index ? row.flow : row.amount
      return { ...row, invested, entry: index === 0, estimated: row.estimated === true && index > 0 }
    })
  }
  const dates = [...new Set(dated.flatMap(track => track.rows.map(row => row.date)))].sort()
  if (!dated.length || dates.length < 2) return { available: false, count: dated.length, series: [], rows: [], foreign: [], estimated: false, realized: { status: 'none' } }
  const convert = (value, track) => convertCurrency(value, track.currency, currency, exchangeRates)
  const series = [], rows = []
  for (const date of dates) {
    let balance = 0, invested = 0, flow = 0, entry = 0, estimated = false
    for (const track of dated) {
      const row = track.rows.filter(candidate => candidate.date <= date).at(-1)
      if (!row) continue
      balance += convert(row.amount, track)
      invested += convert(row.invested, track)
      if (row.date !== date) continue
      // Entering the portfolio is money in, like an application, at the end of the period.
      flow += convert(row.entry ? row.amount : row.flow, track)
      if (row.entry) entry += convert(row.amount, track)
      if (row.estimated) estimated = true
    }
    series.push({ date, balance: round2(balance), invested: round2(invested), estimated })
    rows.push({ date, amount: round2(balance), flow: round2(flow), ...(entry ? { entry: round2(entry) } : {}), ...(estimated ? { estimated: true } : {}) })
  }
  return {
    available: true,
    count: dated.length,
    series,
    // The portfolio as one history: first total, then the money in or out on each date.
    rows: rows.map((row, index) => index ? row : { date: row.date, amount: row.amount, flow: 0 }),
    foreign: [...new Set(dated.map(track => track.currency).filter(code => code !== currency))],
    estimated: series.some(point => point.estimated),
    unmeasured: dated.some(track => track.unmeasured),
    realized: calculatedReturn(rows.map((row, index) => index ? row : { date: row.date, amount: row.amount, flow: 0 }))
  }
}
