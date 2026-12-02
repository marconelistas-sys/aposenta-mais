// Funpresp contribution history (planilha "Extrato de contribuições"). The
// file has no balance: each row shows how one contribution was split (loading
// fee, FCBE, CAR, individual reserves RAN and RAS), the units bought and the
// return to date. The current balance is the sum of RAN, RAS and return.
// Only the table is read. Text in the cells never becomes an instruction.
const columns = ['patrocinador', 'mes/ano competencia', 'data do recolhimento', 'tipo de contribuicao', 'valor da contribuicao', 'taxa de carregamento', 'fcbe', 'car', 'ran(r$)', 'ras(r$)', 'ran(cotas)', 'ras(cotas)', 'rentabilidade']
const moneyFields = ['value', 'fee', 'fcbe', 'car', 'ran', 'ras']

// Exports opened with the wrong encoding show "MÃªs" for "Mês". Undo that
// when the text is valid UTF-8 read as Latin-1.
function repair(value) {
  const text = String(value ?? '').replace(/^(?:﻿|ï»¿)/, '')
  if (!/[ÂÃ]/.test(text) || [...text].some(character => character.charCodeAt(0) > 255)) return text
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(text, character => character.charCodeAt(0))).replace(/^﻿/, '') } catch { return text }
}
const normalize = value => repair(value).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
const trimRow = row => { const copy = row.map(repair); while (copy.length && !copy.at(-1).trim()) copy.pop(); return copy }

// "R$ 1.802,83", "-R$ 31,57" or a plain number. Returns cents.
function cents(text) {
  const clean = text.replace(/[\s ]/g, '')
  if (/^-?\d+(?:\.\d+)?$/.test(clean)) return Math.round(Number(clean) * 100)
  const match = clean.match(/^(-?)R\$(-?)(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})$/)
  if (!match) return Number.NaN
  return (match[1] || match[2] ? -1 : 1) * (Number(match[3].replace(/\./g, '')) * 100 + Number(match[4]))
}
// The same value split at the decimal comma into two cells: "R$ 1.802" and 83.
function splitCents(whole, fraction) {
  const clean = whole.replace(/[\s ]/g, '')
  const match = clean.match(/^(-?)R\$(-?)(\d{1,3}(?:\.\d{3})*|\d+)$/)
  const part = Number(fraction)
  if (!match || !Number.isInteger(part) || part < 0 || part > 99) return Number.NaN
  return (match[1] || match[2] ? -1 : 1) * (Number(match[3].replace(/\./g, '')) * 100 + part)
}
function units(text) {
  const clean = text.replace(/[\s ]/g, '')
  const value = /,/.test(clean) ? Number(clean.replace(/\./g, '').replace(',', '.')) : Number(clean)
  return clean && Number.isFinite(value) ? value : Number.NaN
}
function date(text) {
  const value = text.trim()
  const local = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  let iso = local ? `${local[3]}-${local[2]}-${local[1]}` : ''
  // Spreadsheet serial day (1900 date system).
  if (!local && /^\d{5}(?:\.0+)?$/.test(value)) iso = new Date(Date.UTC(1899, 11, 30) + Number(value) * 86400000).toISOString().slice(0, 10)
  return iso && Number.isFinite(Date.parse(`${iso}T00:00:00Z`)) && new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso ? iso : null
}

// Balance on each payment date: the units held after that day's purchases times
// the unit price paid that day (reserve bought / units bought). Flow: the
// reserves bought since the previous point, the money that actually went in
// after fees, FCBE and CAR. Days without a purchase price (CAR only) carry
// their flow to the next point.
function contributionHistory(entries) {
  const days = new Map()
  for (const row of entries) {
    const day = days.get(row.paid) || { reserve: 0, units: 0, priced: 0, pricedUnits: 0 }
    const units = row.ranUnits + row.rasUnits
    day.reserve += row.ran + row.ras
    day.units += units
    if (Math.abs(units) >= 1) { day.priced += row.ran + row.ras; day.pricedUnits += units }
    days.set(row.paid, day)
  }
  const history = []
  let units = 0, pending = 0
  for (const [date, day] of [...days].sort(([left], [right]) => left.localeCompare(right))) {
    units += day.units
    pending += day.reserve
    const price = day.pricedUnits ? day.priced / 100 / day.pricedUnits : 0
    if (!(price > 0) || units <= 0) continue
    history.push({ date, amount: Math.round(units * price * 100) / 100, flow: pending / 100 })
    pending = 0
  }
  return history
}

export function isFunprespSheet(rows) {
  const header = trimRow(rows?.[0] || []).map(normalize)
  return header.length === columns.length && header.every((name, index) => name === columns[index])
}

export function parseFunprespSheet(rows, { writtenOn = null } = {}) {
  if (!isFunprespSheet(rows)) throw new TypeError('Planilha não reconhecida. Use o extrato de contribuições da Funpresp, com as colunas Patrocinador, RAN(R$), RAS(R$), cotas e Rentabilidade.')
  const entries = []
  rows.slice(1).forEach((source, offset) => {
    const row = trimRow(source)
    if (!row.length) return
    const line = offset + 2
    let values
    if (row.length === 20) {
      // Values split at the decimal comma: two cells per amount, one per unit count.
      values = { value: splitCents(row[4], row[5]), fee: splitCents(row[6], row[7]), fcbe: splitCents(row[8], row[9]), car: splitCents(row[10], row[11]), ran: splitCents(row[12], row[13]), ras: splitCents(row[14], row[15]), ranUnits: units(row[16]), rasUnits: units(row[17]), gain: splitCents(row[18], row[19]) }
    } else if (row.length <= columns.length) {
      values = { value: cents(row[4] || ''), fee: cents(row[5] || ''), fcbe: cents(row[6] || ''), car: cents(row[7] || ''), ran: cents(row[8] || ''), ras: cents(row[9] || ''), ranUnits: units(row[10] || ''), rasUnits: units(row[11] || ''), gain: cents(row[12] || '') }
    } else throw new TypeError(`Linha ${line} da planilha Funpresp tem colunas a mais.`)
    const paid = date(row[2] || '')
    if (!paid || Object.values(values).some(value => !Number.isFinite(value))) throw new TypeError(`Não foi possível ler a linha ${line} da planilha Funpresp.`)
    const parts = moneyFields.slice(1).reduce((sum, field) => sum + values[field], 0)
    // A contribution not yet distributed shows the value with every part at zero.
    const pending = parts === 0 && values.ranUnits === 0 && values.rasUnits === 0 && values.gain === 0
    if (!pending && parts !== values.value) throw new TypeError(`Linha ${line}: o valor da contribuição não confere com taxa, FCBE, CAR, RAN e RAS. Confira se a planilha está completa.`)
    entries.push({ line, sponsor: row[0].trim(), kind: row[3].trim(), paid, ...values })
  })
  if (!entries.length) throw new TypeError('Nenhuma contribuição encontrada na planilha Funpresp.')
  const balance = entries.reduce((sum, row) => sum + row.ran + row.ras + row.gain, 0)
  const totalUnits = entries.reduce((sum, row) => sum + row.ranUnits + row.rasUnits, 0)
  if (balance <= 0 || totalUnits <= 0) throw new TypeError('A planilha Funpresp não mostra saldo positivo nas reservas.')
  // Every contribution is valued at the same unit price today. A row far from
  // it means the cells were not read as intended.
  const price = balance / 100 / totalUnits
  const inconsistent = entries.find(row => Math.abs(row.ranUnits + row.rasUnits) >= 1 && Math.abs((row.ran + row.ras + row.gain) / 100 / (row.ranUnits + row.rasUnits) - price) > price * 0.01)
  if (inconsistent) throw new TypeError(`Linha ${inconsistent.line}: reserva e rentabilidade não correspondem às cotas. Confira a planilha antes de importar.`)
  const sponsors = [...new Set(entries.map(row => row.sponsor).filter(Boolean))].sort()
  const dates = entries.map(row => row.paid).sort()
  const sum = test => entries.filter(row => test.test(row.kind)).reduce((total, row) => total + row.value, 0) / 100
  return {
    provider: 'funpresp',
    name: 'Funpresp',
    sourceAccount: `funpresp:${sponsors.join('+') || 'conta'}`.slice(0, 128),
    currency: 'BRL',
    // The file carries no balance date. The date it was written is a suggestion to confirm.
    asOfDate: writtenOn || '',
    amount: balance / 100,
    // Past balances rebuilt from the purchase prices, oldest first, before asOfDate.
    history: contributionHistory(entries),
    summary: {
      contributions: entries.length,
      first: dates[0],
      last: dates.at(-1),
      units: Math.round(totalUnits * 1e4) / 1e4,
      unitPrice: Math.round(price * 1e6) / 1e6,
      participant: sum(/participante/i),
      sponsor: sum(/patrocinador/i)
    }
  }
}
