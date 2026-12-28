// Only the six-column BB checking-account table is accepted. Cell text is data.
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const headers = ['data', 'lancamento', 'detalhes', 'ndocumento', 'valor', 'tipolancamento']
const isHeader = row => headers.every((header, index) => normalize(row[index]).replace(/[^a-z]/g, '') === header) && !row.slice(6).some(value => value.trim())
const iso = value => {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!match) return null
  const date = `${match[3]}-${match[2]}-${match[1]}`
  return Number.isFinite(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date ? date : null
}
const cents = value => {
  const local = /^[+-]?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}$/.test(value)
  if (!local && !/^[+-]?\d+(?:\.\d{1,2})?$/.test(value)) return Number.NaN
  const amount = Number(local ? value.replaceAll('.', '').replace(',', '.') : value) * 100
  const rounded = Math.round(amount)
  return Number.isSafeInteger(rounded) && Math.abs(amount - rounded) < 0.0001 ? rounded : Number.NaN
}
const quote = value => `"${value.replaceAll('"', '""')}"`

export function parseBbXlsxStatement(sheetRows) {
  const headerIndex = sheetRows.findIndex(row => row.some(value => value.trim()))
  if (headerIndex < 0 || !isHeader(sheetRows[headerIndex])) throw new TypeError('Formato XLSX não suportado. Use o extrato de conta corrente do Banco do Brasil com as colunas Data, Lançamento, Detalhes, N° documento, Valor e Tipo Lançamento.')
  const rows = [], occurrences = new Map()
  let balance = null, openingDate = null, lastDate = null, closed = false
  for (const [index, source] of sheetRows.slice(headerIndex + 1).entries()) {
    const cells = Array.from({ length: 6 }, (_, column) => String(source[column] || '').trim())
    if (!source.some(value => value.trim())) continue
    const fail = message => { throw new TypeError(`Linha ${headerIndex + index + 2} do extrato BB: ${message}`) }
    if (closed) fail('há dados após o saldo final.')
    if (source.slice(6).some(value => value.trim())) fail('colunas não reconhecidas.')
    const [rawDate, title, details, document, rawAmount, rawType] = cells
    const kind = normalize(title), type = normalize(rawType), amount = cents(rawAmount)
    if (!Number.isFinite(amount)) fail('valor inválido.')
    const opening = kind === 'saldo anterior', daily = kind === 'saldo do dia', closing = kind.replace(/\s/g, '') === 'saldo'
    if (opening || daily || closing) {
      if (details || document || type) fail('linha de saldo inválida.')
      if (opening) {
        openingDate = iso(rawDate)
        if (balance !== null || !openingDate) fail('saldo anterior inválido.')
        balance = amount
      } else {
        if (balance === null || amount !== balance) fail('os movimentos não correspondem aos saldos do extrato.')
        if (closing) {
          const end = iso(rawDate)
          if (!end || end < (lastDate || openingDate)) fail('data do saldo final inválida.')
          closed = true
        }
      }
      continue
    }
    const date = iso(rawDate)
    if (!date || balance === null || date < (lastDate || openingDate)) fail('data inválida ou movimentos fora de ordem.')
    if (!title || amount === 0 || !['entrada', 'saida'].includes(type)) fail('lançamento ou tipo inválido.')
    if ((type === 'entrada' && amount < 0) || (type === 'saida' && amount > 0)) fail('o sinal do valor não corresponde ao tipo de lançamento.')
    if (document && !/^\d{1,128}$/.test(document)) fail('número do documento inválido.')
    const base = `${date}:${document}`
    const occurrence = (occurrences.get(base) || 0) + 1
    occurrences.set(base, occurrence)
    rows.push({ date, description: [title, details].filter(Boolean).join(' · '), amount, reference: document ? `BB:XLSX:${base}:${occurrence}` : '' })
    balance += amount
    if (!Number.isSafeInteger(balance)) fail('saldo fora da precisão suportada.')
    lastDate = date
  }
  if (!closed || balance === null || !rows.length) throw new TypeError('Extrato BB incompleto. Confira o saldo anterior, os movimentos e o saldo final.')
  // This export has no account identifier or explicit coverage period. Do not
  // invent an account for portfolio balances or claim complete months from it.
  return {
    format: 'bb',
    text: ['data;descricao;valor;moeda;referencia', ...rows.map(row => `${row.date};${quote(row.description)};${(row.amount / 100).toFixed(2)};BRL;${quote(row.reference)}`)].join('\n')
  }
}
