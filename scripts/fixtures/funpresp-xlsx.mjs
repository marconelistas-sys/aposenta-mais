import { deflateRawSync, crc32 } from 'node:zlib'

// Synthetic Funpresp contribution history. Unit price today: R$ 3,50.
// Balance = RAN + RAS + return = 875,00 + 875,00 - 28,00 + 1.505,00 = 3.227,00.
const header = ['Patrocinador', 'Mês/Ano Competência', 'Data do Recolhimento', 'Tipo de Contribuição', 'Valor da Contribuição', 'Taxa de Carregamento', 'FCBE', 'CAR', 'RAN(R$)', 'RAS(R$)', 'RAN(Cotas)', 'RAS(Cotas)', 'Rentabilidade']
// [competence, paid, type, value, fee, fcbe, car, ran, ras, ranUnits, rasUnits, return] in cents
export const funprespEntries = [
  ['13/2026', '24/11/2026', 'NORMAL - GR. NATALINA - PARTICIPANTE', 180283, 5859, 24302, 0, 150122, 0, 430, 0, 378],
  ['45658', '22/05/2025', 'ESTORNO - NORMAL - PARTICIPANTE - VIA MAPA', -3157, -118, -421, 0, -2618, 0, -8, 0, -182],
  ['45658', '24/01/2025', 'CAR - COBERTURAS CONSOLIDADAS - PARTICIPANTE', 18099, 0, 0, 0, 0, 0, 0, 0, 0],
  ['45627', '23/12/2024', 'CAR - COBERTURAS CONSOLIDADAS - PARTICIPANTE', 50697, 0, 0, 50697, 0, 0, 0, 0, 0],
  ['45627', '23/12/2024', 'RAN NORMAL PATROC - PATROCINADOR', 100000, 3250, 13480, 0, 83270, 0, 250, 0, 4230],
  ['45627', '23/12/2024', 'RAN NORMAL PARTIC - PARTICIPANTE', 100000, 3250, 13480, 0, 83270, 0, 250, 0, 4230]
]

// Opened with the wrong encoding: UTF-8 bytes read as Latin-1 ("MÃªs").
const mojibake = text => Buffer.from(text, 'utf8').toString('latin1')
const thousands = value => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const sign = value => value < 0 ? '-' : ''
const whole = value => `${sign(value)}R$ ${thousands(Math.trunc(Math.abs(value) / 100))}`
const money = value => `${whole(value)},${String(Math.abs(value) % 100).padStart(2, '0')}`

// split: the export most people get, values split at the decimal comma into two cells.
export function funprespRows({ layout = 'split', sponsor = 'SJXX', entries = funprespEntries } = {}) {
  const rows = [[layout === 'split' ? mojibake(`﻿${header[0]}`) : header[0], ...header.slice(1).map(name => layout === 'split' ? mojibake(name) : name)]]
  for (const [competence, paid, type, ...amounts] of entries) {
    const [value, fee, fcbe, car, ran, ras, ranUnits, rasUnits, gain] = amounts
    const pair = amount => layout === 'split' ? [{ s: mojibake(whole(amount)) }, { n: `${Math.abs(amount) % 100}.0` }] : [{ s: money(amount) }]
    rows.push([{ s: sponsor }, /^\d+$/.test(competence) ? { n: `${competence}.0` } : { s: competence }, { s: paid }, { s: type },
      ...[value, fee, fcbe, car, ran, ras].flatMap(pair), { n: `${ranUnits}` }, { n: `${rasUnits}` }, ...pair(gain)])
  }
  return rows.map(row => row.map(cell => typeof cell === 'string' ? { s: cell } : cell))
}

const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const column = index => (index >= 26 ? String.fromCharCode(64 + Math.floor(index / 26)) : '') + String.fromCharCode(65 + (index % 26))

function zip(files, { method = 8, date = '2026-12-02' } = {}) {
  const [year, month, day] = date.split('-').map(Number)
  const dosDate = ((year - 1980) << 9) | (month << 5) | day
  const locals = [], centrals = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = Buffer.from(name), raw = Buffer.from(text)
    const data = method === 8 ? deflateRawSync(raw) : raw
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(method, 8)
    local.writeUInt16LE(0, 10); local.writeUInt16LE(dosDate, 12); local.writeUInt32LE(crc32(raw), 14)
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(nameBytes.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(method, 10); central.writeUInt16LE(0, 12); central.writeUInt16LE(dosDate, 14); central.writeUInt32LE(crc32(raw), 16)
    central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42)
    locals.push(local, nameBytes, data)
    centrals.push(central, nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  const count = Object.keys(files).length
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

export function xlsxFromRows(rows, options) {
  const strings = []
  const index = new Map()
  const shared = value => { if (!index.has(value)) { index.set(value, strings.length); strings.push(value) } return index.get(value) }
  const sheetRows = rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((cell, cellIndex) => {
    const reference = `${column(cellIndex)}${rowIndex + 1}`
    return 'n' in cell ? `<c r="${reference}" s="1"><v>${cell.n}</v></c>` : `<c r="${reference}" s="1" t="s"><v>${shared(cell.s)}</v></c>`
  }).join('')}</row>`).join('')
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  return zip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="${main}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet state="visible" name="Sheet1" sheetId="1" r:id="rId3"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="${main}" count="${strings.length}" uniqueCount="${strings.length}">${strings.map(value => `<si><t>${escape(value)}</t></si>`).join('')}</sst>`,
    'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${main}"><sheetData>${sheetRows}</sheetData></worksheet>`
  }, options)
}

export function syntheticFunprespXlsx({ layout = 'split', method = 8, date = '2026-12-02', entries } = {}) {
  return xlsxFromRows(funprespRows({ layout, entries }), { method, date })
}
