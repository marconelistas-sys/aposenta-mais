import { escapeHtml, privateCurrency } from './formatters.js'

const statusLabels = {
  unmatched: 'Sem aplicação correspondente. Cadastre ou ajuste o nome na Carteira e reimporte.',
  ambiguous: 'Mais de uma aplicação compatível. Ajuste os nomes na Carteira antes de importar.',
  older: 'Data igual ou anterior ao saldo cadastrado. Saldo preservado.',
  superseded: 'Há um saldo mais recente neste lote.',
  conflict: 'Saldos diferentes para a mesma aplicação e data. Confira os arquivos.'
}
export function renderStatementInvestmentReview(rows = [], state, { missing = [], falls = new Map() } = {}) {
  if (!rows?.length && !missing.length) return ''
  const date = value => value ? escapeHtml(value.split('-').reverse().join('/')) : 'não informada'
  const fallNote = row => {
    const fall = falls.get(row.key)
    if (!fall) return ''
    const value = privateCurrency(fall.unexplained, state.valuesHidden, true, row.currency)
    return `<p class="statement-balance-warning" role="note" data-statement-balance-fall>O saldo cai ${value} sem resgate importado, e isso contaria como prejuízo no rendimento. ${fall.pending ? `Há ${fall.pending} ${fall.pending === 1 ? 'resgate detectado' : 'resgates detectados'} neste período: marque a linha na prévia abaixo e escolha este investimento em Na Carteira.` : 'Se foi um resgate, importe o extrato em que ele aparece ou, na linha dele, escolha Investimento: aplicação ou resgate.'}</p>`
  }
  const missingBlock = missing.length ? `<h3>Aplicações que não aparecem mais</h3><p>Estavam nesta conta e não estão na lista do extrato mais recente. Marque só se foram resgatadas por completo.</p><ul>${missing.map(row => `<li><label><input type="checkbox" data-statement-missing-investment="${escapeHtml(row.key)}" ${row.selected ? 'checked' : ''} /><strong>${escapeHtml(row.investmentName)} foi encerrada</strong></label><small>Saldo na Carteira: ${privateCurrency(row.previousAmount, state.valuesHidden, true, row.currency)} · Data: ${date(row.previousDate)} · Extrato até ${date(row.asOfDate)}</small><p>${row.selected ? 'Vai para Investimentos encerrados, com saldo zero e sem aporte mensal. O dinheiro resgatado já está no saldo da conta, se ela também for atualizada.' : 'Sem marcar, o saldo antigo continua na Carteira.'}${row.unclear ? ' Atenção: há no extrato uma aplicação sem correspondência clara. Pode ser esta, com outro nome.' : ''}</p></li>`).join('')}</ul>` : ''
  if (!rows.length) return `<section class="statement-investment-review" data-statement-investment-review>${missingBlock}</section>`
  return `<section class="statement-investment-review" data-statement-investment-review><h3>Aplicações Financeiras</h3><p>Os saldos atualizam a Carteira, sem criar receitas ou despesas. Só datas mais recentes substituem saldos datados. Se a data atual não foi informada, marque a aplicação para confirmar o primeiro saldo de referência. Na mesma data, o extrato substitui o saldo calculado por aplicações e resgates.</p><ul>${rows.map(row => `<li><label>${row.status === 'update' ? `<input type="checkbox" data-statement-investment-balance="${escapeHtml(row.key)}" ${row.selected ? 'checked' : ''} aria-label="Atualizar saldo de ${escapeHtml(row.name)}" />` : ''}<strong>${escapeHtml(row.name)}</strong></label><p>${row.investmentName ? `Carteira: ${escapeHtml(row.investmentName)} · ` : ''}${privateCurrency(row.amount, state.valuesHidden, true, row.currency)} em ${date(row.asOfDate)}</p>${row.investmentId ? `<small>Saldo atual: ${privateCurrency(row.previousAmount, state.valuesHidden, true, row.currency)} · Data: ${date(row.previousDate)}</small>` : ''}<p>${escapeHtml(statusLabels[row.status] || (row.confirm ? 'Mesma data do saldo cadastrado, com outro valor. Marque para usar o valor do extrato.' : row.previousDate ? 'Saldo mais recente. Atualização selecionada pode ser desmarcada.' : 'Data atual não informada. Confirme o saldo inicial marcando esta aplicação.'))}</p>${fallNote(row)}</li>`).join('')}</ul><p>${rows.filter(row => row.selected).length} saldos selecionados para atualização.</p>${missingBlock}</section>`
}

const accountStatusLabels = {
  update: 'O saldo do Patrimônio passa a ser o saldo final deste extrato.',
  current: 'O Patrimônio já tem este saldo.',
  older: 'O item já tem um saldo mais recente. Saldo preservado.',
  conflict: 'Saldos diferentes para a mesma conta e data. Confira os arquivos.',
  skipped: 'O saldo desta conta não será registrado no Patrimônio.'
}

// One row per account and currency, with the latest closing balance of the batch.
export function renderStatementAccountReview(rows, { unlinkedCash = [], state }) {
  if (!rows?.length) return ''
  const date = value => value ? escapeHtml(value.split('-').reverse().join('/')) : 'não informada'
  const options = row => row.linked
    ? `<option value="${escapeHtml(row.target)}" selected>${escapeHtml(row.investmentName)}</option>`
    : [`<option value="new" ${row.target === 'new' ? 'selected' : ''}>Criar ${escapeHtml(row.label)} em Caixa</option>`, ...unlinkedCash.map(item => `<option value="${escapeHtml(item.id)}" ${row.target === item.id ? 'selected' : ''}>Atualizar ${escapeHtml(item.name)}</option>`), `<option value="" ${row.target ? '' : 'selected'}>Não registrar</option>`].join('')
  const spare = unlinkedCash.filter(item => !rows.some(row => row.target === item.id))
  return `<section class="statement-investment-review" data-statement-account-review><h3>Saldos das contas</h3><p>O caixa do Patrimônio usa o saldo final do último extrato de cada conta. Extratos mais antigos não substituem um saldo mais recente.</p><ul>${rows.map(row => `<li><strong>${escapeHtml(row.label)}</strong><p>Saldo final: ${privateCurrency(row.amount, state.valuesHidden, true, row.currency)} em ${date(row.asOfDate)}${row.amount < 0 ? ' · Saldo negativo entra como zero.' : ''}</p>${row.investmentId && row.status !== 'skipped' ? `<small>No Patrimônio hoje: ${privateCurrency(row.previousAmount, state.valuesHidden, true, row.previousCurrency)} · Data: ${date(row.previousDate)}</small>` : ''}<label class="form-field"><span>No Patrimônio</span><select data-statement-account-target="${escapeHtml(row.key)}" ${row.linked ? 'disabled' : ''}>${options(row)}</select></label><p>${escapeHtml(accountStatusLabels[row.status])}</p></li>`).join('')}</ul>${spare.length ? `<p>Itens de caixa sem extrato vinculado: ${spare.map(item => escapeHtml(item.name)).join(', ')}. Se algum representa uma destas contas, escolha-o acima ou exclua-o na Carteira para não contar o mesmo dinheiro duas vezes.</p>` : ''}</section>`
}
