import { previewRedemption, registerRedemption, state, undoRedemption } from '../../app/state.js'
import { needsIncludedAnswer, newRedemptionAccount, outsideRedemption } from '../../domain/investment-redemption.js'
import { investmentBalanceCurrency, investmentNativeAmount, investmentNativeContribution } from '../../domain/investment-currency.js'
import { convertCurrency } from '../../shared/exchange-rates.js'
import { currencySymbol } from '../../shared/currencies.js'
import { escapeHtml, privateCurrency } from '../../shared/formatters.js'
import { enhanceMoneyInputs, parseMoney, readMoneyFormData, setFormFieldValue } from '../../shared/money-input.js'
import { showFormError } from '../../app/form-guidance.js'

const brDate = value => value.split('-').reverse().join('/')
const money = (value, currency) => privateCurrency(value, state.valuesHidden, true, currency)

export const redemptionDialog = '<dialog class="cash-edit-dialog redemption-dialog" data-redemption-dialog aria-labelledby="redemption-title"></dialog>'

// Redemptions registered here, read from the balance history of the investment.
export function redemptionList(investment) {
  const rows = (investment.balanceHistory || []).filter(row => row.transfer).reverse()
  if (!rows.length) return ''
  const currency = investmentBalanceCurrency(investment, state.currency)
  return `<div data-investment-redemptions><dt>Resgates registrados na Carteira</dt><dd>${rows.slice(0, 3).map(row => `${brDate(row.date)} · ${row.transfer < 0 ? 'Saiu' : 'Entrou'} · ${money(Math.abs(row.transfer), currency)}`).join('<br>')}${rows.length > 3 ? `<br>e mais ${rows.length - 3}` : ''}<small>Já estão no saldo. Fora das receitas e despesas.</small></dd></div>`
}

export function closedInvestmentsSection() {
  const rows = [...(state.plan.closedInvestments || [])].sort((a, b) => b.closedAt.localeCompare(a.closedAt))
  if (!rows.length) return ''
  return `<details class="panel disclosure closed-investments" data-closed-investments><summary>Investimentos encerrados (${rows.length})</summary><p>Resgatados por completo. Não entram nos totais, só no histórico da carteira.</p><ul>${rows.map(row => `<li><div><strong>${escapeHtml(row.name)}</strong><span>Encerrado em ${brDate(row.closedAt)} · resgate final de ${money(row.closedAmount, row.currency)}${row.destination ? ` para ${escapeHtml(row.destination)}` : ', fora da Carteira'}</span></div><button class="text-button text-button--danger" type="button" data-remove-closed-investment="${escapeHtml(row.id)}" aria-label="Apagar ${escapeHtml(row.name)} do histórico">Apagar do histórico</button></li>`).join('')}</ul></details>`
}

function formMarkup(investment) {
  const currency = investmentBalanceCurrency(investment, state.currency)
  const balance = investmentNativeAmount(investment, state.currency)
  const today = new Date().toISOString().slice(0, 10)
  const others = state.plan.investments.filter(item => item.id !== investment.id)
  const option = item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)} (${escapeHtml(investmentBalanceCurrency(item, state.currency))})</option>`
  const group = (label, rows) => rows.length ? `<optgroup label="${label}">${rows.map(option).join('')}</optgroup>` : ''
  const imported = state.cashFlow.items.some(item => item.statementInternalTransfer && item.statementInvestmentId === investment.id && item.type === 'income')
  const notes = [
    investment.assetClass === 'pension' ? 'O app não calcula o imposto do resgate de previdência. Informe quanto caiu no destino.' : '',
    investment.liquidity === 'restricted' ? 'Este investimento está como restrito ou com prazo. Resgatar antes pode ter custo.' : '',
    imported ? 'Resgates importados do extrato e ligados a este investimento já saíram do saldo. Não registre o mesmo resgate de novo.' : ''
  ].filter(Boolean)
  const prefix = `<span class="input-prefix">${currencySymbol(currency)}</span>`
  return `<form data-redemption-form>
    <div class="cash-edit-dialog__header"><div><p class="eyebrow">RESGATAR</p><h2 id="redemption-title">${escapeHtml(investment.name)}</h2></div><button class="icon-button" type="button" data-close-redemption aria-label="Fechar resgate">×</button></div>
    <p class="cash-edit-dialog__source">Saldo atual: ${money(balance, currency)}${investment.balanceAsOf ? `, de ${brDate(investment.balanceAsOf)}` : ''}. O app só registra o resgate, não move dinheiro no banco.</p>
    ${notes.map(note => `<p class="redemption-note" role="note">${note}</p>`).join('')}
    <input type="hidden" name="redemptionInvestment" value="${escapeHtml(investment.id)}">
    <div class="form-grid form-grid--two">
      <div class="redemption-amount"><label class="form-field"><span class="form-field__label">Quanto você resgatou</span><span class="input-shell">${prefix}<input type="number" name="redemptionAmount" min="0.01" max="1000000000" step="0.01" required autofocus></span></label><button class="text-button" type="button" data-redeem-all>Resgatar tudo</button></div>
      <label class="form-field"><span class="form-field__label">Data do resgate</span><span class="input-shell"><input type="date" name="redemptionDate" value="${today}" max="${today}" ${investment.balanceAsOf && investment.balanceAsOf <= today ? `min="${investment.balanceAsOf}"` : ''} required></span></label>
      <label class="form-field"><span class="form-field__label">Saldo no dia, antes do resgate</span><span class="input-shell">${prefix}<input type="number" name="redemptionBalance" min="0" max="1000000000" step="0.01" value="${balance}" required></span><small>Se rendeu desde o último saldo, atualize aqui.</small></label>
      <label class="form-field"><span class="form-field__label">Para onde foi o dinheiro</span><span class="input-shell"><select name="redemptionDestination" data-option-order="original" required><option value="">Escolha</option>${group('Contas', others.filter(item => item.assetClass === 'cash'))}<option value="${newRedemptionAccount}">Nova conta</option>${group('Outros investimentos', others.filter(item => item.assetClass !== 'cash'))}<option value="${outsideRedemption}">Saiu da Carteira (gastei, doei ou conta fora do app)</option></select></span></label>
      <label class="form-field" data-redemption-account hidden><span class="form-field__label">Nome da nova conta</span><span class="input-shell"><input name="redemptionAccount" maxlength="60" value="Conta corrente" autocomplete="off" disabled required></span></label>
      <label class="form-field" data-redemption-received hidden><span class="form-field__label">Quanto caiu no destino</span><span class="input-shell"><span class="input-prefix" data-redemption-prefix></span><input type="number" name="redemptionReceived" min="0.01" max="1000000000" step="0.01" disabled required></span><small>Se houve imposto ou taxa, informe o valor líquido.</small></label>
      <label class="form-field" data-redemption-included hidden><span class="form-field__label" data-redemption-included-label></span><span class="input-shell"><select name="redemptionIncluded" data-option-order="original" disabled required><option value="">Escolha</option><option value="yes">Sim, já está no saldo</option><option value="no">Não, some ao saldo</option></select></span></label>
      <label class="form-field" data-redemption-contribution hidden><span class="form-field__label">Aporte mensal de ${money(investmentNativeContribution(investment, state.currency) || 0, currency)}</span><span class="input-shell"><select name="redemptionContribution" data-option-order="original" disabled><option value="stop">Parar</option><option value="move">Passar para o destino</option></select></span></label>
    </div>
    <div class="redemption-preview" data-redemption-preview aria-live="polite"></div>
    <div class="cash-edit-dialog__actions"><button class="button button--secondary" type="button" data-close-redemption>Cancelar</button><button class="button button--primary" type="submit">Registrar resgate</button></div>
  </form>`
}

const amountOf = field => { try { return parseMoney(field.value) } catch { return null } }

function readInput(form) {
  const data = readMoneyFormData(form)
  const number = name => data.has(name) && data.get(name) !== '' ? Number(data.get(name)) : undefined
  return {
    id: data.get('redemptionInvestment'), date: data.get('redemptionDate'), amount: number('redemptionAmount'), balance: number('redemptionBalance'),
    destination: data.get('redemptionDestination'), accountName: data.get('redemptionAccount') || '', received: number('redemptionReceived'),
    included: data.get('redemptionIncluded') || undefined, contribution: data.get('redemptionContribution') || 'stop'
  }
}

function toggle(form, selector, visible) {
  const box = form.querySelector(selector)
  box.hidden = !visible
  box.querySelectorAll('input, select').forEach(field => { field.disabled = !visible })
}

function previewMarkup(result) {
  const row = (label, before, after) => `<div><dt>${label}</dt><dd>${before} <span aria-label="passa para">→</span> <strong>${after}</strong></dd></div>`
  return `<h3>O que muda</h3><dl>
    ${row(escapeHtml(result.name), money(result.before, result.currency), money(result.remaining, result.currency))}
    ${result.destination ? row(escapeHtml(result.destination.name), money(result.destination.before, result.destination.currency), money(result.destination.after, result.destination.currency)) : ''}
    ${result.cost > 0 ? `<div><dt>Imposto, taxas ou câmbio</dt><dd>${money(result.cost, result.currency)}</dd></div>` : ''}
    ${row('Total da Carteira', money(result.totalBefore, state.currency), money(result.totalAfter, state.currency))}
  </dl><p>${result.closes ? 'O investimento será encerrado e fica no histórico. ' : ''}${result.included ? 'O destino não muda, porque o saldo já inclui este dinheiro. ' : ''}Não conta como receita nem despesa no orçamento.${result.outside ? ' Se você gastou o dinheiro, lance a despesa no Orçamento.' : ''}</p>`
}

function sync(form) {
  const field = name => form.elements.namedItem(name)
  const source = state.plan.investments.find(item => item.id === field('redemptionInvestment').value)
  if (!source) return
  const choice = field('redemptionDestination').value
  const target = state.plan.investments.find(item => item.id === choice)
  const currency = investmentBalanceCurrency(source, state.currency)
  const targetCurrency = target ? investmentBalanceCurrency(target, state.currency) : currency
  const inside = Boolean(choice) && choice !== outsideRedemption
  const amount = amountOf(field('redemptionAmount')), balance = amountOf(field('redemptionBalance'))
  toggle(form, '[data-redemption-account]', choice === newRedemptionAccount)
  toggle(form, '[data-redemption-received]', inside)
  form.querySelector('[data-redemption-prefix]').textContent = currencySymbol(targetCurrency)
  const received = field('redemptionReceived')
  // Follows the redeemed amount until the person types another value.
  if (received.dataset.typed === undefined) setFormFieldValue(received, amount > 0 ? convertCurrency(amount, currency, targetCurrency, state.exchangeRates) : '')
  const ask = needsIncludedAnswer(target, field('redemptionDate').value)
  if (ask) form.querySelector('[data-redemption-included-label]').textContent = `O saldo de ${target.name}, de ${brDate(target.balanceAsOf)}, já inclui este dinheiro?`
  toggle(form, '[data-redemption-included]', ask)
  toggle(form, '[data-redemption-contribution]', inside && amount !== null && amount === balance && investmentNativeContribution(source, state.currency) > 0)
  const preview = form.querySelector('[data-redemption-preview]')
  if (!(amount > 0) || !choice || (ask && !field('redemptionIncluded').value)) { preview.innerHTML = '<p>Preencha os campos para ver o que muda.</p>'; return }
  try { preview.innerHTML = previewMarkup(previewRedemption(readInput(form))) } catch (error) { preview.innerHTML = `<p class="redemption-warning">${escapeHtml(error.message)}</p>` }
}

export function bindRedemption(root, { render, notify }) {
  root.addEventListener('click', event => {
    const open = event.target.closest('[data-redeem-investment]')
    if (open) {
      if (state.valuesHidden) { notify('Mostre os valores para registrar um resgate.'); return }
      const investment = (state.plan.investments || []).find(item => item.id === open.dataset.redeemInvestment)
      const dialog = root.querySelector('[data-redemption-dialog]')
      if (!investment || !dialog) return
      dialog.innerHTML = formMarkup(investment)
      enhanceMoneyInputs(dialog)
      sync(dialog.querySelector('form'))
      dialog.showModal()
      return
    }
    if (event.target.closest('[data-close-redemption]')) { event.target.closest('dialog').close(); return }
    const all = event.target.closest('[data-redeem-all]')
    if (all) {
      const form = all.closest('form')
      const balance = amountOf(form.elements.namedItem('redemptionBalance'))
      if (balance !== null) setFormFieldValue(form.elements.namedItem('redemptionAmount'), balance)
      sync(form)
    }
  })
  const changed = event => {
    const form = event.target.closest?.('[data-redemption-form]')
    if (!form) return
    if (event.type === 'input' && event.target.name === 'redemptionReceived') event.target.dataset.typed = ''
    // Another destination can mean another currency: the typed value no longer applies.
    if (event.target.name === 'redemptionDestination') delete form.elements.namedItem('redemptionReceived').dataset.typed
    sync(form)
  }
  root.addEventListener('input', changed)
  root.addEventListener('change', changed)
  root.addEventListener('submit', event => {
    const form = event.target.closest('[data-redemption-form]')
    if (!form) return
    event.preventDefault()
    try {
      const result = registerRedemption(readInput(form))
      form.closest('dialog').close()
      render()
      notify(`Resgate de ${money(result.amount, result.currency)} registrado em ${result.name}.${result.closes ? ' Investimento encerrado.' : ` Saldo: ${money(result.remaining, result.currency)}.`}`, {
        label: 'Desfazer',
        run: () => { undoRedemption(); render(); notify('Resgate desfeito.') }
      })
    } catch (error) {
      showFormError(form, error.message)
    }
  })
}
