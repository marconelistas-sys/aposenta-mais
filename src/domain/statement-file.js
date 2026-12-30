import { inspectStatementText } from './statement-import.js'
import { parsePdfStatement } from './pdf-statement.js'
import { isPensionStatement, parsePensionBalance } from './pension-balance-import.js'
import { isInterStatement, parseInterStatement } from './inter-statement.js'
import { readXlsxSheet } from './xlsx-file.js'
import { parseBbXlsxStatement } from './bb-xlsx-statement.js'

// Retain coordinates so the debit and credit columns remain distinct.
export function pdfTextLines(items) {
  const lines = []
  for (const item of items.filter(item => typeof item.str === 'string' && item.str.trim()).sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4])) {
    let line = lines.find(line => Math.abs(line.y - item.transform[5]) < 2)
    if (!line) { line = { y: item.transform[5], items: [] }; lines.push(line) }
    line.items.push(item)
  }
  return lines.map(line => {
    let text = ''
    for (const item of line.items.sort((a, b) => a.transform[4] - b.transform[4])) {
      const column = Math.round(item.transform[4] / 4)
      text += ' '.repeat(Math.max(text.length ? 1 : 0, column - text.length)) + item.str
    }
    return text
  }).join('\n')
}

export async function readStatementFile(file, options = {}) {
  if (!file || !file.size || file.size > 1024 * 1024) throw new TypeError('Selecione um arquivo de até 1 MB.')
  let text, sourceAccount, format, period, internalTransferReferences, creditCardBill, investmentBalances, accountBalances, investmentsListed
  const xlsx = /\.xlsx$/i.test(file.name) || file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  const pdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
  const rawText = xlsx ? '' : pdf ? await readPdfText(file) : await readText(file)
  if (!xlsx && isPensionStatement(rawText)) {
    const snapshot = parsePensionBalance(rawText)
    return { text: rawText, inspection: {
      format: 'bvk', sourceAccount: snapshot.sourceAccount,
      headers: ['Data', 'Descrição', 'Valor'], delimiter: ';',
      suggestedMapping: { date: 0, description: 1, amount: 2 },
      rows: [], totalRows: 0, truncatedRows: 0, investmentBalances: [snapshot]
    } }
  }
  const inter = !pdf && isInterStatement(rawText)
  if (xlsx || pdf || inter) {
    const parsed = xlsx ? parseBbXlsxStatement((await readXlsxSheet(new Uint8Array(await file.arrayBuffer()))).rows) : inter ? parseInterStatement(rawText) : parsePdfStatement(rawText)
    text = parsed.text
    sourceAccount = parsed.sourceAccount
    format = parsed.format
    period = parsed.period
    creditCardBill = parsed.creditCardBill
    investmentBalances = parsed.investmentBalances
    accountBalances = parsed.accountBalances
    investmentsListed = parsed.investmentsListed
    internalTransferReferences = parsed.internalTransferReferences
  } else {
    text = rawText
  }
  const inspection = inspectStatementText(text, options)
  if (sourceAccount) inspection.sourceAccount = sourceAccount
  if (format) inspection.format = format
  if (period) inspection.period = period
  if (creditCardBill) inspection.creditCardBill = creditCardBill
  if (investmentBalances) inspection.investmentBalances = investmentBalances
  if (investmentsListed && sourceAccount && period?.end) inspection.investmentCoverage = { sourceAccount, asOfDate: period.end }
  // Closing balance of each account and currency, at the end of the statement period.
  if (accountBalances?.length && sourceAccount && period?.end) inspection.accountBalances = accountBalances.map(row => ({ ...row, bank: format, sourceAccount, asOfDate: period.end }))
  if (internalTransferReferences?.size) {
    for (const row of inspection.rows) row.internalTransfer = internalTransferReferences.has(row.cells[inspection.suggestedMapping.reference])
  }
  return { text, inspection }
}

// Bank CSV exports are UTF-8 or Windows-1252. Invalid UTF-8 means the latter,
// so accented headers and names such as "Lançamento" stay readable.
async function readText(file) {
  const text = await file.text()
  if (!text.includes('\uFFFD') || typeof file.arrayBuffer !== 'function') return text
  return new TextDecoder('windows-1252').decode(await file.arrayBuffer())
}

export async function readPdfText(file) {
  if (!file || !file.size || file.size > 1024 * 1024) throw new TypeError('Selecione um PDF de até 1 MB.')
  let pdfjs
  try {
    // .js works with existing servers that don't register the .mjs MIME type.
    pdfjs = await import('../../public/vendor/pdfjs/pdf.min.js')
  } catch (cause) {
    throw new TypeError('Não foi possível carregar o leitor de PDF. Atualize a página e selecione o arquivo novamente.', { cause })
  }
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../../public/vendor/pdfjs/pdf.worker.min.js', import.meta.url).href
  let task
  try {
    task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useSystemFonts: true })
    const pdf = await task.promise
    if (pdf.numPages > 50) throw new TypeError('Use um PDF com até 50 páginas.')
    const pages = []
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index)
      pages.push(pdfTextLines((await page.getTextContent()).items))
    }
    const pdfText = pages.join('\n\f\n')
    return pdfText
  } catch (error) {
    if (error instanceof TypeError) throw error
    throw new TypeError('Não foi possível ler o PDF. Use um PDF sem senha, com texto selecionável.')
  } finally {
    await task?.destroy()
  }
}
