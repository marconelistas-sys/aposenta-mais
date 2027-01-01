// Only table rows become transactions. Document prose never supplies instructions.
// Revolut statements (German) have one section per product of the account, e.g.
// "Konto (E-Geld)": a summary with opening balance, totals and closing balance,
// then the movements in date order with the running balance. A section without
// movements has only the summary.
const number = "\\d{1,3}(?:['’.,]?\\d{3})*[.,]\\d{2}"
const title = /(?:^|\s)([A-Z]{3})-Kontoauszug(?:\s|$)/
const periodLine = /^Bilanz-Zusammenfassung\s+Von\s+(\d{1,2})\.\s*(\p{L}+)\s+(\d{4})\s+bis\s+(\d{1,2})\.\s*(\p{L}+)\s+(\d{4})$/u
const columns = /^Datum\s+Beschreibung\s+Geldausgang\s+Geldeingang(\s+Kontostand)?/
const footer = /^(?:Verlorene oder gestohlene Karte melden|©)/
const detail = /^(?:Referenz|Gebühr|Von|An|Karte|Wechselkurs|Revolut-Kurs)\b[^:]*:/
const foreignAmount = new RegExp(`^(${number})\\s*(R\\$|€|\\$|US\\$|BRL|EUR|USD|CHF)$`)
const currencyCodes = { R$: 'BRL', '€': 'EUR', $: 'USD', US$: 'USD' }
const months = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember']
const supportedCurrencies = ['CHF', 'EUR', 'BRL', 'USD']

const iso = (day, month, year) => {
  const date = `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`
  return Number.isFinite(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date ? date : null
}
const cents = value => {
  const result = Number(value.replace(/\D/g, '')) * (value.startsWith('-') ? -1 : 1)
  if (!Number.isSafeInteger(result)) throw new TypeError('Valor fora da precisão suportada no extrato Revolut.')
  return result
}
const mismatch = () => new TypeError('Os movimentos do PDF Revolut não correspondem aos saldos do resumo. Confira se o arquivo está completo.')

export function isRevolutStatement(text) {
  const normalized = text.normalize('NFC')
  return /Revolut Bank UAB/.test(normalized) && title.test(normalized) && /Bilanz-Zusammenfassung/.test(normalized)
}

export function parseRevolutStatement(text) {
  if (!isRevolutStatement(text)) throw new TypeError('Formato do extrato Revolut não reconhecido.')
  const normalized = text.normalize('NFC').replace(/[\u00a0\u202f]/g, ' ')
  const statementCurrencies = new Set([...normalized.matchAll(new RegExp(title, 'g'))].map(match => match[1]))
  const [currency] = statementCurrencies
  if (statementCurrencies.size > 1) throw new TypeError('O PDF contém moedas diferentes da conta Revolut. Use um extrato por moeda.')
  if (!supportedCurrencies.includes(currency)) throw new TypeError(`Moeda ${currency} não suportada no extrato Revolut. Use CHF, EUR, BRL ou USD.`)
  const accounts = new Set([...normalized.matchAll(/IBAN\s+([A-Z]{2}\d{2}[A-Z0-9]{10,30})\b/g)].map(match => match[1]))
  const [sourceAccount] = accounts
  if (!sourceAccount) throw new TypeError('IBAN ausente no extrato Revolut.')
  if (accounts.size > 1) throw new TypeError('O PDF contém contas Revolut diferentes. Use um extrato por arquivo.')

  const symbol = { CHF: 'CHF', EUR: '(?:€|EUR)', BRL: '(?:R\\$|BRL)', USD: '(?:US\\$|\\$|USD)' }[currency]
  const money = `(-?${number})\\s*${symbol}`
  const summary = new RegExp(`^(.+?)\\s+${money}\\s+${money}\\s+${money}\\s+${money}$`)
  const transaction = new RegExp(`^(\\d{2})\\.(\\d{2})\\.(\\d{4})\\s+(.+?)\\s+${money}\\s+${money}$`)
  const sections = []
  let section = null, current = null, table = false, skipping = false
  for (const raw of normalized.split(/\r?\n/)) {
    // The table can go on after a page break, with or without its header.
    if (raw.includes('\f')) { skipping = false; current = null; continue }
    const line = raw.trim()
    if (!line || skipping) continue
    if (footer.test(line)) { skipping = true; continue }
    if (line.startsWith('Bilanz-Zusammenfassung')) {
      const match = line.match(periodLine)
      const month = name => months.indexOf(name.toLowerCase()) + 1
      const start = match && iso(match[1], month(match[2]), match[3]), end = match && iso(match[4], month(match[5]), match[6])
      if (!start || !end || start > end) throw new TypeError('Período inválido no extrato Revolut.')
      section = { start, end, products: [], total: null, rows: [] }
      sections.push(section)
      table = false
      current = null
      continue
    }
    if (!section) continue
    const header = line.match(columns)
    if (header) {
      // Pending and reverted movements have no running balance and stay out.
      table = Boolean(header[1])
      current = null
      continue
    }
    if (!table) {
      const match = !section.total && line.match(summary)
      if (match) {
        const [opening, outgoing, incoming, closing] = match.slice(2).map(cents)
        const row = { product: match[1], opening, outgoing, incoming, closing }
        if (opening - outgoing + incoming !== closing) throw mismatch()
        if (match[1] === 'Gesamt') section.total = row
        else section.products.push(row)
      }
      continue
    }
    const match = line.match(transaction)
    if (match) {
      const date = iso(match[1], match[2], match[3])
      if (!date || date < section.start || date > section.end) throw new TypeError('Data inválida ou fora do período no extrato Revolut.')
      current = { date, description: [match[4]], details: [], value: cents(match[5]), balance: cents(match[6]) }
      section.rows.push(current)
      continue
    }
    if (/^\d{2}\.\d{2}\.\d{4}\s/.test(line)) throw new TypeError('Não foi possível ler um movimento do PDF Revolut.')
    if (!current) continue
    const foreign = line.match(foreignAmount)
    if (foreign) {
      const code = currencyCodes[foreign[2]] || foreign[2]
      // The received amount lets a transfer be matched with the other account.
      if (code !== currency) current.details.push(`${code} ${(cents(foreign[1]) / 100).toFixed(2)}`)
    } else if (detail.test(line)) {
      if (/^Referenz:/.test(line)) current.details.push(line.slice(9).trim())
      // The converted amount shares the line of the fee.
      else if (/^Gebühr:/.test(line)) current.details.push(line.split(/\s{2,}/)[0])
      current.complete = true
    } else if (!current.complete) current.description.push(line)
  }

  const balances = new Map()
  for (const { end, products, total, rows } of sections) {
    const sum = field => products.reduce((result, row) => result + row[field], 0)
    if (!products.length || !total || ['opening', 'outgoing', 'incoming', 'closing'].some(field => sum(field) !== total[field])) throw new TypeError('Resumo incompleto no extrato Revolut. Confira se o arquivo está completo.')
    const [main, ...others] = products
    if (others.some(row => row.outgoing || row.incoming)) throw new TypeError('O extrato Revolut tem movimentos em mais de um produto na mesma seção. Este formato ainda não é suportado.')
    // Debit or credit comes from the change of the running balance, which also
    // detects missing movements.
    let balance = main.opening, outgoing = 0, incoming = 0
    for (const row of rows) {
      row.amount = row.balance - balance
      if (row.value <= 0 || Math.abs(row.amount) !== row.value) throw mismatch()
      if (row.amount < 0) outgoing += row.value
      else incoming += row.value
      balance = row.balance
    }
    if (balance !== main.closing || outgoing !== main.outgoing || incoming !== main.incoming) throw mismatch()
    for (const { product, closing } of products) if (!balances.has(product) || end >= balances.get(product).end) balances.set(product, { end, closing })
  }
  const quote = value => `"${value.replaceAll('"', '""')}"`
  const rows = sections.flatMap(item => item.rows)
  return {
    format: 'revolut',
    sourceAccount,
    period: { start: sections.map(item => item.start).sort()[0], end: sections.map(item => item.end).sort().at(-1) },
    accountBalances: [{ currency, amount: [...balances.values()].reduce((sum, row) => sum + row.closing, 0) / 100 }],
    // A period without movements is valid: the balance is still useful.
    allowEmpty: true,
    text: ['data;descricao;valor;moeda', ...rows.map(row => `${row.date};${quote([row.description.join(' '), ...row.details].join(' · '))};${(row.amount / 100).toFixed(2)};${currency}`)].join('\n')
  }
}
