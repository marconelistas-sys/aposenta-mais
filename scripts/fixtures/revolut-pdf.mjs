import { textItems, textPdf } from './text-pdf.mjs'

// Synthetic Revolut statements (German, CHF). No account holder or real bank
// transactions. Column positions are in units of 4 points, as in pdfTextLines.
const heading = [
  [[97, 'CHF-Kontoauszug']],
  [[116, 'Generiert am 01.02.2027']],
  [[122, 'Revolut Bank UAB']],
  [[10, 'Cliente Exemplo']],
  [[10, 'Musterstrasse 1'], [88, 'IBAN'], [94, 'LT000000000000000001']],
  [[10, '8000'], [88, 'BIC'], [94, 'REVOLT21']]
]
const summary = (period, product, opening, outgoing, incoming, closing) => [
  [[10, 'Bilanz-Zusammenfassung'], [107, period]],
  [[11, 'Produkt'], [63, 'Eröffnungssaldo'], [84, 'Geldausgang'], [104, 'Geldeingang'], [127, 'Schlusssaldo']],
  ...[product, 'Gesamt'].map(label => [[11, label], [63, `${opening} CHF`], [84, `${outgoing} CHF`], [104, `${incoming} CHF`], [129, `${closing} CHF`]]),
  [[10, 'Der Saldo auf deinem Kontoauszug kann von dem in deiner App angezeigten Saldo abweichen.']]
]
const columns = [[11, 'Datum'], [31, 'Beschreibung'], [84, 'Geldausgang'], [104, 'Geldeingang'], [128, 'Kontostand']]
const out = (date, description, amount, balance) => [[11, date], [31, description], [84, `${amount} CHF`], [129, `${balance} CHF`]]
const received = (date, description, amount, balance) => [[11, date], [31, description], [104, `${amount} CHF`], [129, `${balance} CHF`]]
const footer = [
  [[21, 'Verlorene oder gestohlene Karte melden'], [61, 'Revolut Bank UAB ist eine in der Republik Litauen zugelassene Bank.']],
  [[21, '+370 0 000 0000'], [61, 'Die Einlagen sind durch das litauische Einlagensicherungssystem geschützt.']],
  [[10, '© 2027 Revolut Bank UAB'], [127, 'Seite 1 von 1']]
]

// Movements split across two pages. The second page has no column header.
export const revolutPages = () => [[
  ...heading,
  ...summary('Von 1. Januar 2027 bis 31. Januar 2027', 'Konto (E-Geld)', '100.00', '1’190.15', '2’000.00', '909.85'),
  [[10, 'Kontotransaktionen von 1. Januar 2027 bis 31. Januar 2027']],
  columns,
  received('01.01.2027', 'Google Pay Einzahlung von *0000', '2’000.00', '2’100.00'),
  [[31, 'Von: *1111']],
  out('02.01.2027', 'Internationale Überweisung an Cliente Exemplo de', '1’166.65', '933.35'),
  [[31, 'Sobrenome']],
  [[31, 'Referenz: Gesendet von Revolut']],
  [[31, 'Gebühr: 0.25 CHF'], [84, '1’166.40 CHF']],
  [[84, '7’500.00R$']],
  [[31, 'An: Cliente Exemplo de Sobrenome, 000000']],
  ...footer
], [
  ...heading,
  out('03.01.2027', 'Migros', '11.75', '921.60'),
  out('03.01.2027', 'Migros', '11.75', '909.85'),
  ...footer
]]

// Two products of the same account, without movements.
export const emptyRevolutPages = () => [
  [...heading, ...summary('Von 30. Dezember 2026 bis 30. Dezember 2026', 'Konto (Girokonto)', '0.00', '0.00', '0.00', '0.00'), ...footer],
  [...heading, ...summary('Von 30. Dezember 2026 bis 31. Dezember 2026', 'Konto (E-Geld)', '0.00', '0.00', '0.00', '0.00'), ...footer]
]

export const revolutTextItems = textItems
// 0x92 is the typographic apostrophe in the WinAnsi encoding of the test font.
export const syntheticRevolutPdf = (pages = revolutPages()) => textPdf(pages.map(rows => rows.map(row => row.map(([column, text]) => [column, text.replaceAll('’', '\x92')]))))
