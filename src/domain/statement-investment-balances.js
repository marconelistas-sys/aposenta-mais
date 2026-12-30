import { currencies } from '../shared/currencies.js'
import { investmentBalanceCurrency, investmentNativeAmount, round2, syncInvestmentCurrencies } from './investment-currency.js'
import { createStatementDescriptionMatcher } from './statement-description-matching.js'
import { isAccountBalanceItem } from './statement-account-balances.js'

const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/^bb\s+/, '')
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
export const investmentBalanceKey = row => JSON.stringify([row.sourceAccount, normalize(row.name), row.currency, row.asOfDate, row.amount])

export function sanitizeStatementInvestmentBalance(row) {
  if (!row || typeof row.name !== 'string' || !row.name.trim() || typeof row.sourceAccount !== 'string' || !row.sourceAccount || !currencies[row.currency] || !validDate(row.asOfDate) || !Number.isFinite(row.amount) || row.amount < 0 || row.amount > 1e9) return null
  return { name: row.name.trim().slice(0, 120), sourceAccount: row.sourceAccount.slice(0, 128), currency: row.currency, asOfDate: row.asOfDate, amount: round2(row.amount) }
}

// Parse actual holdings only, separately from transactions and credit offers.
export function bbInvestmentBalances(text, { sourceAccount, asOfDate }) {
  const rows = []
  let section = false
  for (const raw of text.split(/\r?\n|\f/)) {
    const line = raw.trim()
    const title = normalize(line)
    if (title === 'aplicacoes financeiras') { section = true; continue }
    if (!section || !line || /^total\b/.test(title)) continue
    if (/^(extrato de conta corrente|cliente|periodo|informacoes)\b/.test(title)) { section = false; continue }
    const match = line.match(/^(.+?)\s+(?:R\$\s*)?((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})(?:\s*\(\+\))?\s*$/)
    if (!match || /\d+,\d{2}/.test(match[1])) throw new TypeError('Saldo de aplicação financeira ilegível no extrato BB. Nenhum saldo foi atualizado.')
    const row = sanitizeStatementInvestmentBalance({ name: match[1], amount: Number(match[2].replaceAll('.', '').replace(',', '.')), currency: 'BRL', sourceAccount, asOfDate })
    if (!row) throw new TypeError('Saldo de aplicação financeira inválido no extrato BB.')
    rows.push(row)
  }
  return rows
}

// The statement lists the applications of the account, even when none is left.
// Without the section or a zero total, an absent application means nothing.
export function bbListsInvestments(text) {
  return text.split(/\r?\n|\f/).some(raw => normalize(raw) === 'aplicacoes financeiras' || /^total\s+aplicacoes\s+financeiras\s+(?:r\s+)?0\s+00$/.test(normalize(raw)))
}

// Applications linked to an account that its most recent statement no longer
// lists. Never applied alone: the person says whether they were closed.
export function missingInvestments(coverages, snapshots, investments, { currency, exchangeRates } = {}) {
  const latest = new Map()
  for (const row of coverages) if (row && validDate(row.asOfDate) && !(latest.get(row.sourceAccount) >= row.asOfDate)) latest.set(row.sourceAccount, row.asOfDate)
  return [...latest].flatMap(([sourceAccount, asOfDate]) => {
    const present = snapshots.filter(row => row.sourceAccount === sourceAccount && row.asOfDate === asOfDate)
    const candidates = investments.filter(item => item.statementAccount === sourceAccount && !isAccountBalanceItem(item) && investmentNativeAmount(item, currency) > 0 && item.balanceAsOf && item.balanceAsOf < asOfDate)
    if (!candidates.length) return []
    // Any listed name that points to it, even ambiguously, means it may still be there.
    const found = new Set(previewInvestmentBalances(present, investments, { currency, exchangeRates }).rows.map(row => row.investmentId))
    const unclear = previewInvestmentBalances(present, investments, { currency, exchangeRates }).rows.some(row => ['ambiguous', 'conflict', 'unmatched'].includes(row.status))
    return candidates.filter(item => !found.has(item.id)).map(item => ({ key: JSON.stringify([sourceAccount, item.id, asOfDate]), investmentId: item.id, investmentName: item.name, asOfDate, sourceAccount, currency: investmentBalanceCurrency(item, currency), previousAmount: investmentNativeAmount(item, currency), previousDate: item.balanceAsOf, unclear }))
  })
}

// A lower balance without its redemption would be read as a loss. movements:
// linked or detected ones, with investmentId ('' when unknown) and selected.
export const unexplainedFallShare = 0.05
export function balanceFallWarnings(rows, movements) {
  return new Map(rows.filter(row => row.selected && row.previousDate && row.amount < row.previousAmount).flatMap(row => {
    const inPeriod = movements.filter(item => item.currency === row.currency && item.date > row.previousDate && item.date <= row.asOfDate)
    const flow = inPeriod.filter(item => item.selected && item.investmentId === row.investmentId).reduce((sum, item) => sum + (item.type === 'expense' ? item.amount : -item.amount), 0)
    const unexplained = round2(row.previousAmount + flow - row.amount)
    if (unexplained <= Math.max(0.01, row.previousAmount * unexplainedFallShare)) return []
    const pending = inPeriod.filter(item => item.type === 'income' && (!item.selected || !item.investmentId) && (!item.investmentId || item.investmentId === row.investmentId)).length
    return [[row.key, { unexplained, pending }]]
  }))
}

// Balance worked out from linked movements, not read from a statement or typed.
function isDerivedBalance(investment, currency) {
  const base = investment.movementBase
  return Boolean(base) && investment.balanceSource === 'statement' && base.asOf === investment.balanceAsOf && base.date !== investment.balanceAsOf && round2(base.result) === round2(investmentNativeAmount(investment, currency))
}

export function previewInvestmentBalances(snapshots, investments, { currency, exchangeRates, allowUndated = false } = {}) {
  const unique = new Map()
  for (const candidate of snapshots) {
    const row = sanitizeStatementInvestmentBalance(candidate)
    if (!row) throw new TypeError('Saldo de investimento inválido. Nenhuma alteração foi salva.')
    unique.set(investmentBalanceKey(row), row)
  }
  const rows = [...unique.values()].map(snapshot => {
    const pension = snapshot.sourceAccount.startsWith('bvk:')
    const eligible = investments.filter(item => !isAccountBalanceItem(item) && (!pension || item.assetClass === 'pension') && investmentBalanceCurrency(item, currency) === snapshot.currency && (!item.statementAccount || item.statementAccount === snapshot.sourceAccount))
    const exact = eligible.filter(item => (normalize(item.name) === normalize(snapshot.name) || (pension && normalize(item.name).split(' ').includes('bvk')) || (item.statementAccount === snapshot.sourceAccount && normalize(item.statementInvestmentName) === normalize(snapshot.name))))
    const matcher = exact.length ? null : createStatementDescriptionMatcher(eligible.map(item => ({ item: { ...item, type: 'investment' }, key: normalize(item.name) })))
    const matches = exact.length ? exact : (matcher(normalize(snapshot.name), 'investment') || []).map(match => match.item)
    const investment = matches.length === 1 ? matches[0] : null
    // On the same date the statement wins over a derived balance. Over a balance
    // typed or read before, only when the person confirms it.
    const sameDate = Boolean(investment?.balanceAsOf) && snapshot.asOfDate === investment.balanceAsOf && round2(investmentNativeAmount(investment, currency)) !== snapshot.amount
    const confirm = sameDate && !isDerivedBalance(investment, currency)
    const status = sameDate && (!confirm || allowUndated) ? 'update' : matches.length > 1 ? 'ambiguous' : !investment ? 'unmatched' : !investment.balanceAsOf && !allowUndated ? 'undated' : investment.balanceAsOf && snapshot.asOfDate <= investment.balanceAsOf ? 'older' : 'update'
    return { ...snapshot, key: investmentBalanceKey(snapshot), investmentId: investment?.id, investmentName: investment?.name, previousDate: investment?.balanceAsOf, previousAmount: investment ? investmentNativeAmount(investment, currency) : null, status, ...(confirm && status === 'update' ? { confirm: true } : {}) }
  })
  for (const row of rows) {
    if (row.status !== 'update' || investments.find(item => item.id === row.investmentId)?.statementAccount) continue
    if (new Set(rows.filter(peer => peer.investmentId === row.investmentId).map(peer => peer.sourceAccount)).size > 1) row.status = 'ambiguous'
  }
  for (const row of rows.filter(row => row.status === 'update')) {
    const peers = rows.filter(peer => peer.investmentId === row.investmentId && peer.status !== 'older' && peer.status !== 'undated')
    const latest = peers.reduce((date, peer) => peer.asOfDate > date ? peer.asOfDate : date, row.asOfDate)
    if (row.asOfDate < latest) row.status = 'superseded'
    else if (new Set(peers.filter(peer => peer.asOfDate === latest).map(peer => `${peer.amount}:${peer.sourceAccount}`)).size > 1) row.status = 'conflict'
  }
  const updates = rows.filter(row => row.status === 'update')
  const next = investments.map(investment => {
    const row = updates.find(row => row.investmentId === investment.id)
    if (!row) return investment
    return { ...investment, currency: row.currency, amount: row.amount, nativeAmount: row.amount, balanceAsOf: row.asOfDate, balanceSource: 'statement', statementAccount: row.sourceAccount, statementInvestmentName: row.name }
  })
  return { rows, updates, investments: updates.length ? syncInvestmentCurrencies(next, currency, exchangeRates) : investments }
}
