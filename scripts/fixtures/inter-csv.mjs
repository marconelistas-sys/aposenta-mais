// Synthetic Banco Inter checking-account export: newest first, running
// balance after each row. No real account or counterparty.
export function syntheticInterCsv() {
  return [
    ' Extrato Conta Corrente ',
    'Conta ;123456789',
    'Período ;01/11/2026 a 30/11/2026',
    'Saldo ;900,00',
    '',
    'Data Lançamento;Histórico;Descrição;Valor;Saldo',
    '30/11/2026;Compra no débito;Padaria Exemplo       Cidade Teste Bra;-25,50;1.033,00',
    '30/11/2026;Compra no débito;Posto Exemplo         Belo Horizontbra;-16,60;1.058,50',
    '23/11/2026;Pix recebido;Cliente Exemplo;1.500,00;1.075,10',
    '23/11/2026;Pix enviado ;Escola Exemplo;-940,00;-424,90',
    '06/11/2026;Pix enviado ;Feira Exemplo;-70,00;515,10',
    '06/11/2026;Pix enviado ;Feira Exemplo;-70,00;585,10',
    '04/11/2026;Pix recebido;Cliente Exemplo;655,10;655,10'
  ].join('\r\n')
}
