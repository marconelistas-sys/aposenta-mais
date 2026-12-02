// Only table rows become transactions. Header text never supplies instructions.
// Banco Inter exports the checking account as a semicolon CSV: a short header
// (Conta, Período, Saldo) and one row per movement, newest first, with the
// running balance after each movement.
const money = /^-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}$/
const tableHeader = /^Data Lan\S{1,2}amento;Hist\S{1,2}rico;Descri\S{1,3}o;Valor;Saldo$/i

const cents = value => {
  const text = value.trim()
  if (!money.test(text)) return Number.NaN
  const result = Number(text.replace(/[.,]/g, ''))
  return Number.isSafeInteger(result) ? result : Number.NaN
}
const iso = value => {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!match) return null
  const date = `${match[3]}-${match[2]}-${match[1]}`
  return Number.isFinite(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date ? date : null
}
// Card purchases carry the card network's fixed-width merchant field: 22
// characters of name, 13 of city and the 3-letter country, e.g.
// "Terra Park Estacionamebelo Horizontbra". Other rows are kept as written.
const merchant = (kind, value) => {
  const raw = value.replace(/^\s+/, '')
  const fixed = /compra/i.test(kind) && raw.length === 38 && /^[a-z]{3}$/i.test(raw.slice(35))
  const text = fixed ? [raw.slice(0, 22), raw.slice(22, 35)].map(part => part.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' · ') : raw
  return text.replace(/\s+/g, ' ').trim()
}
const lines = text => text.replace(/^\uFEFF/, '').normalize('NFC').split(/\r?\n/).map(line => line.replace(/\u00a0/g, ' ').trim())
const field = (rows, name) => rows.find(line => new RegExp(`^${name}\\s*;`, 'i').test(line))?.split(';').slice(1).join(';').trim() || ''

export function isInterStatement(text) {
  if (typeof text !== 'string') return false
  const rows = lines(text.slice(0, 4096))
  return /^Extrato Conta Corrente$/i.test(rows.find(Boolean) || '') && rows.some(line => tableHeader.test(line.replace(/\s*;\s*/g, ';')))
}

export function parseInterStatement(text) {
  if (!isInterStatement(text)) throw new TypeError('Formato do extrato Banco Inter não reconhecido.')
  const rows = lines(text)
  const headerIndex = rows.findIndex(line => tableHeader.test(line.replace(/\s*;\s*/g, ';')))
  const preamble = rows.slice(0, headerIndex)
  const account = field(preamble, 'Conta').replace(/\s/g, '')
  if (!/^[\d-]{4,20}$/.test(account)) throw new TypeError('Conta ausente no extrato Banco Inter.')
  const period = field(preamble, 'Per\\S{1,2}odo').match(/^(\d{2}\/\d{2}\/\d{4})\s+a\s+(\d{2}\/\d{2}\/\d{4})$/)
  const start = period && iso(period[1]), end = period && iso(period[2])
  if (!start || !end || start > end) throw new TypeError('Período ausente ou inválido no extrato Banco Inter.')
  const movements = rows.slice(headerIndex + 1).flatMap((line, index) => {
    if (!line) return []
    // The description is not quoted and may itself contain a semicolon.
    const parts = line.split(';')
    const cells = parts.length < 5 ? [] : [parts[0], parts[1], parts.slice(2, -2).join(';'), ...parts.slice(-2)]
    const date = iso(cells[0] || ''), amount = cents(cells[3] || ''), balance = cents(cells[4] || '')
    if (!date || !Number.isFinite(amount) || !Number.isFinite(balance)) throw new TypeError(`Não foi possível ler a linha ${headerIndex + index + 2} do extrato Banco Inter.`)
    if (date < start || date > end) throw new TypeError('Movimento fora do período no extrato Banco Inter.')
    if (amount === 0) throw new TypeError('Movimento de valor zero no extrato Banco Inter.')
    return [{ date, kind: cells[1].trim(), counterparty: merchant(cells[1], cells[2]), amount, balance }]
  })
  if (!movements.length) throw new TypeError('Nenhum movimento encontrado no extrato Banco Inter.')
  // Newest first. Read from the oldest: each balance is the previous one plus
  // the movement, which detects missing or edited rows.
  const ordered = movements.reverse()
  if (ordered.some((row, index) => index && row.date < ordered[index - 1].date)) throw new TypeError('Movimentos fora de ordem no extrato Banco Inter.')
  if (ordered.some((row, index) => index && ordered[index - 1].balance + row.amount !== row.balance)) throw new TypeError('Os movimentos do extrato Banco Inter não correspondem aos saldos. Confira se o arquivo está completo.')
  // Inter gives no transaction id. Date, amount and running balance identify a
  // movement, also when the same Pix appears twice on a day or in an overlapping export.
  const occurrences = new Map()
  const reference = row => {
    const base = `${account}:${row.date}:${row.amount}:${row.balance}`
    const occurrence = (occurrences.get(base) || 0) + 1
    occurrences.set(base, occurrence)
    return `Inter:${base}:${occurrence}`
  }
  const description = row => [row.counterparty, row.kind].filter(Boolean).join(' · ')
  const quote = value => `"${value.replaceAll('"', '""')}"`
  return {
    format: 'inter',
    sourceAccount: `Inter:${account}`,
    period: { start, end },
    // Closing balance after the last movement. The header Saldo can differ
    // from it (it may reflect movements after the period), so it is not used.
    accountBalances: [{ currency: 'BRL', amount: ordered.at(-1).balance / 100 }],
    text: ['data;descricao;valor;moeda;referencia', ...ordered.map(row => `${row.date};${quote(description(row))};${(row.amount / 100).toFixed(2)};BRL;${quote(reference(row))}`)].join('\n')
  }
}
