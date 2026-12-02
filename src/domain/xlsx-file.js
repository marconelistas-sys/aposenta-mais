// Minimal reader for the first worksheet of an .xlsx file: cell values only.
// Formulas, styles, drawings and other sheets are ignored, and text in the
// sheet never becomes an instruction. Uses the platform DecompressionStream,
// so no zip library is bundled.
const entryLimit = 4 * 1024 * 1024
const rowLimit = 5000
const columnLimit = 60

export function isZipFile(bytes) {
  return bytes?.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4
}

function zipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = -1
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 22 - 65535); index--) {
    if (view.getUint32(index, true) === 0x06054b50) { end = index; break }
  }
  if (end < 0) throw new TypeError('Planilha inválida ou incompleta.')
  const count = view.getUint16(end + 10, true)
  let offset = view.getUint32(end + 16, true)
  if (count === 0xffff || offset === 0xffffffff) throw new TypeError('Planilha em formato não suportado.')
  const entries = new Map()
  for (let index = 0; index < count; index++) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) throw new TypeError('Planilha inválida ou incompleta.')
    const flags = view.getUint16(offset + 8, true)
    const nameLength = view.getUint16(offset + 28, true)
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength))
    entries.set(name, {
      encrypted: Boolean(flags & 1),
      method: view.getUint16(offset + 10, true),
      time: view.getUint16(offset + 12, true),
      date: view.getUint16(offset + 14, true),
      compressedSize: view.getUint32(offset + 20, true),
      size: view.getUint32(offset + 24, true),
      local: view.getUint32(offset + 42, true)
    })
    offset += 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true)
  }
  return { view, entries }
}

async function entryText(bytes, zip, name) {
  const entry = zip.entries.get(name)
  if (!entry) return null
  if (entry.encrypted) throw new TypeError('Planilhas protegidas por senha não são aceitas.')
  if (entry.size > entryLimit) throw new TypeError('Planilha grande demais.')
  const local = entry.local
  if (local + 30 > bytes.length || zip.view.getUint32(local, true) !== 0x04034b50) throw new TypeError('Planilha inválida ou incompleta.')
  const start = local + 30 + zip.view.getUint16(local + 26, true) + zip.view.getUint16(local + 28, true)
  const data = bytes.subarray(start, start + entry.compressedSize)
  if (data.length !== entry.compressedSize) throw new TypeError('Planilha inválida ou incompleta.')
  if (entry.method === 0) return new TextDecoder().decode(data)
  if (entry.method !== 8 || typeof DecompressionStream !== 'function') throw new TypeError('Planilha em formato não suportado.')
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const chunks = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.length
      // The declared size can be wrong. Stop at the limit either way.
      if (total > entryLimit) throw new TypeError('Planilha grande demais.')
      chunks.push(value)
    }
  } catch (error) {
    if (error instanceof TypeError && /Planilha/.test(error.message)) throw error
    throw new TypeError('Não foi possível descompactar a planilha.')
  } finally {
    reader.releaseLock()
  }
  const output = new Uint8Array(total)
  let position = 0
  for (const chunk of chunks) { output.set(chunk, position); position += chunk.length }
  return new TextDecoder().decode(output)
}

const decodeXml = value => value
  .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
const runs = xml => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(match => decodeXml(match[1])).join('')
const attribute = (attributes, name) => attributes.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]
const columnIndex = reference => [...reference.replace(/\d+$/, '')].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1

function firstSheetPath(workbook, relations) {
  const id = workbook && attribute(workbook.match(/<sheet\b[^>]*>/)?.[0] || '', 'r:id')
  const relation = id && relations && [...relations.matchAll(/<Relationship\b[^>]*>/g)].map(match => match[0]).find(tag => attribute(tag, 'Id') === id)
  const target = relation && attribute(relation, 'Target')
  if (!target) return 'xl/worksheets/sheet1.xml'
  return target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`
}

// DOS date of the worksheet entry: when the file was written.
function entryDate(entry) {
  if (!entry?.date) return null
  const date = `${(entry.date >> 9) + 1980}-${String((entry.date >> 5) & 15).padStart(2, '0')}-${String(entry.date & 31).padStart(2, '0')}`
  return Number.isFinite(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date ? date : null
}

// Returns the first worksheet as rows of strings, indexed by column, and the date the file was written.
export async function readXlsxSheet(bytes) {
  if (!isZipFile(bytes)) throw new TypeError('O arquivo não é uma planilha .xlsx.')
  const zip = zipEntries(bytes)
  const path = firstSheetPath(await entryText(bytes, zip, 'xl/workbook.xml'), await entryText(bytes, zip, 'xl/_rels/workbook.xml.rels'))
  const sheet = await entryText(bytes, zip, path)
  if (!sheet) throw new TypeError('A planilha não contém uma aba legível.')
  const shared = [...((await entryText(bytes, zip, 'xl/sharedStrings.xml')) || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(match => runs(match[1]))
  const rows = []
  for (const match of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    if (rows.length >= rowLimit) throw new TypeError(`Use uma planilha com até ${rowLimit} linhas.`)
    const row = []
    for (const cell of match[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const reference = attribute(cell[1], 'r')
      const index = reference ? columnIndex(reference) : row.length
      if (index < 0 || index >= columnLimit) continue
      const type = attribute(cell[1], 't'), body = cell[2] || ''
      const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1]
      const value = type === 's' ? shared[Number(raw)] ?? '' : type === 'inlineStr' ? runs(body) : raw === undefined ? '' : decodeXml(raw)
      while (row.length < index) row.push('')
      row[index] = value
    }
    rows.push(row)
  }
  return { rows, writtenOn: entryDate(zip.entries.get(path)) }
}
