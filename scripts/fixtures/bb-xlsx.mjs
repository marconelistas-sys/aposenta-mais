import { xlsxFromRows } from './funpresp-xlsx.mjs'

// Synthetic values and counterparties in the bank's six-column layout.
export function bbXlsxRows() {
  return [
    ['Data', 'Lançamento', 'Detalhes', 'N° documento', 'Valor', 'Tipo Lançamento'],
    ['27/12/2025', 'Saldo Anterior', ' ', ' ', '5.000,00', ' '],
    ['02/01/2026', 'Cobrança de Juros', '', '511000001', '-3,00', 'Saída'],
    ['02/01/2026', 'Cobrança de I.O.F.', '', '391000001', '-2,00', 'Saída'],
    ['00/00/0000', 'Saldo do dia', ' ', ' ', '4.995,00', ' '],
    ['10/01/2026', 'Pagto cartão crédito', 'VISA EXEMPLO', '10600001', '-1.500,00', 'Saída'],
    ['10/01/2026', 'BB Seguro Residencial', 'SEGURADORA EXEMPLO', '16001', '-200,00', 'Saída'],
    ['00/00/0000', 'Saldo do dia', ' ', ' ', '3.295,00', ' '],
    ['16/01/2026', 'Pix - Recebido', '16/01 13:26 PESSOA EXEMPLO', '5100000001', '400,00', 'Entrada'],
    ['00/00/0000', 'Saldo do dia', ' ', ' ', '3.695,00', ' '],
    ['25/01/2026', 'Tarifa MSG - Mês Anterior', 'Cobrança referente 10/01/2026', '992000001', '-5,00', 'Saída'],
    ['00/00/0000', 'Saldo do dia', ' ', ' ', '3.690,00', ' '],
    ['26/01/2026', 'Transferência enviada', '26/01 16:22 DESTINATÁRIO EXEMPLO', '604000000000001', '-900,00', 'Saída'],
    ['31/01/2026', 'S A L D O', ' ', ' ', '2.790,00', ' ']
  ]
}

export function syntheticBbXlsx({ rows = bbXlsxRows(), ...options } = {}) {
  return xlsxFromRows(rows.map(row => row.map(value => typeof value === 'number' ? { n: String(value) } : { s: value })), options)
}
