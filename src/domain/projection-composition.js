// Composição do patrimônio financeiro projetado, ano a ano, para as barras empilhadas
// da Projeção patrimonial. Duas leituras que somam o mesmo saldo de fim de ano:
// - origem: de onde veio o dinheiro, acumulado desde o patrimônio de partida;
// - alocação: em que classe ele está no fechamento do ano.
// Identidade do modelo anual (annual-investment-projection.js):
// variação = saldo do orçamento + rendimentos + créditos previdenciários − imposto sobre resgates.

const finite = Number.isFinite

// De baixo para cima. Os negativos descem a partir do zero, na mesma ordem.
export const originSegments = Object.freeze([
  { key: 'originOpening', label: 'Patrimônio de partida', color: '#228567' },
  { key: 'originPension', label: 'Créditos previdenciários acumulados', color: '#64748b' },
  { key: 'originSavings', label: 'Sobras do orçamento acumuladas', color: '#2855c7' },
  { key: 'originReturns', label: 'Rendimentos reais acumulados', color: '#7c69a8' },
  { key: 'originWithdrawals', label: 'Saques para cobrir o orçamento', color: '#2855c7', hatch: true },
  { key: 'originTax', label: 'Imposto sobre resgates acumulado', color: '#9a6b00', hatch: true }
])

export const allocationSegments = Object.freeze([
  { key: 'allocPension', label: 'Previdência privada', color: '#7c69a8', match: bucket => bucket.kind === 'pension' },
  { key: 'allocFund', label: 'Fundos', color: '#aa7a22', match: bucket => bucket.kind === 'fund' },
  { key: 'allocFixed', label: 'Renda fixa', color: '#2855c7', match: bucket => bucket.kind === 'fixed-income' },
  { key: 'allocEquity', label: 'Ações e renda variável', color: '#c56538', match: bucket => bucket.kind === 'equity' },
  { key: 'allocOther', label: 'Outros investimentos', color: '#64748b', match: bucket => !['pension', 'fund', 'fixed-income', 'equity', 'cash'].includes(bucket.kind) },
  { key: 'allocCash', label: 'Caixa e liquidez', color: '#228567', match: bucket => bucket.kind === 'cash' && bucket.id !== 'projected-cash' },
  { key: 'allocUnallocated', label: 'Sobras não investidas (caixa do planejamento)', color: '#228567', hatch: true, match: bucket => bucket.id === 'projected-cash' && bucket.amount > 0 },
  { key: 'allocDeficit', label: 'Déficit não coberto', color: '#b8324c', hatch: true, match: bucket => bucket.id === 'projected-cash' && bucket.amount < 0 }
])

const tolerance = total => 1e-6 * Math.max(1, Math.abs(total))

// Origem calculada nas linhas reais e convertida pelo índice de preços da linha exibida:
// somar fluxos nominais de anos diferentes misturaria moedas, e o rendimento nominal
// ainda carrega a correção do saldo pela inflação.
export function originComposition(realRows, displayRows = realRows) {
  const need = ['previousFinancial', 'freeCashFlow', 'financialReturn', 'pensionCredits', 'financialAssets']
  if (!realRows.length || realRows.length !== displayRows.length || !realRows.every(row => need.every(key => finite(row[key])))) return null
  const opening = realRows[0].previousFinancial
  let savings = 0, withdrawals = 0, returns = 0, pension = 0, tax = 0
  return realRows.map((row, index) => {
    savings += Math.max(0, row.freeCashFlow)
    withdrawals += Math.min(0, row.freeCashFlow)
    returns += row.financialReturn
    pension += row.pensionCredits
    tax -= row.withdrawalTax ?? 0
    const residual = row.financialAssets - (opening + savings + withdrawals + returns + pension + tax)
    if (Math.abs(residual) > tolerance(row.financialAssets)) throw new Error('A composição da origem não fecha com o patrimônio financeiro.')
    const factor = finite(displayRows[index].priceFactor) && displayRows[index].priceBasis === 'nominal' ? displayRows[index].priceFactor : 1
    // O resíduo de ponto flutuante fica nos rendimentos, a parcela de fechamento.
    return { originOpening: opening * factor, originPension: pension * factor, originSavings: savings * factor, originReturns: (returns + residual) * factor, originWithdrawals: withdrawals * factor, originTax: tax * factor }
  })
}

// Alocação pelos saldos de fim de ano de cada investimento (já na base exibida).
export function allocationComposition(displayRows) {
  if (!displayRows.length || !displayRows.every(row => Array.isArray(row.wealthBreakdown?.financial) && finite(row.financialAssets) && row.wealthBreakdown.financial.every(bucket => finite(bucket.amount)))) return null
  return displayRows.map(row => {
    const values = Object.fromEntries(allocationSegments.map(segment => [segment.key, 0]))
    for (const bucket of row.wealthBreakdown.financial) values[allocationSegments.find(segment => segment.match(bucket)).key] += bucket.amount
    const sum = Object.values(values).reduce((total, value) => total + value, 0)
    if (Math.abs(sum - row.financialAssets) > tolerance(row.financialAssets)) throw new Error('A composição por classe não fecha com o patrimônio financeiro.')
    return values
  })
}

// Segmentos com valor visível (≥ 0,5 em algum ano) e as linhas com as parcelas somadas.
export function projectionComposition(kind, realRows, displayRows) {
  const definitions = kind === 'allocation' ? allocationSegments : originSegments
  const values = kind === 'allocation' ? allocationComposition(displayRows) : originComposition(realRows, displayRows)
  if (!values) return null
  const segments = definitions.filter(segment => values.some(row => Math.abs(row[segment.key]) >= 0.5)).map(({ match, ...segment }) => segment)
  return { kind, segments, rows: displayRows.map((row, index) => ({ ...row, ...values[index] })) }
}

// Maiores restos: as parcelas arredondadas na unidade somam exatamente o total arredondado.
export function roundToTotal(values) {
  const total = values.reduce((sum, value) => sum + value, 0)
  const out = values.map(Math.floor)
  let rest = Math.round(total) - out.reduce((sum, value) => sum + value, 0)
  values.map((value, index) => [value - out[index], index]).sort((a, b) => b[0] - a[0]).forEach(([, index]) => { if (rest > 0) { out[index] += 1; rest -= 1 } })
  return out
}
