// Referências do Índice Pulso em Meu plano (docs/product/indice-pulso.md, H5).
// Cinco campos numéricos: percentuais digitados em % ("25"), meses e relação.
// Vírgula ou ponto como decimal. Valida tudo ou não grava nada, com a mensagem
// em cada campo (aria-invalid + aria-describedby). "Restaurar referências
// padrão" grava null (setPulseReferences(null)). A hipótese de O é 4% (o artigo
// usa 5%; decisão D3 do spec). Não são valores em dinheiro:
// o formulário aparece também com os valores ocultos.
import { state } from '../../app/state.js'
import { pulseDefaults, pulseReferenceKeys, pulseReferenceLimits, resolvePulseReferences, validatePulseReferences } from '../../domain/pulse-index.js'
import { escapeHtml } from '../../shared/formatters.js'

export const pulseReferencesId = 'referencias-pulso'

export const pulseReferenceFields = Object.freeze({
  savingsTarget: Object.freeze({ label: 'Meta de poupança', unit: '% da renda', indicator: 'Poupança: 20 pontos ao poupar esta parte da renda.' }),
  debtZeroAt: Object.freeze({ label: 'Parcelas que zeram o Uso do crédito', unit: '% da renda do mês', indicator: 'Uso do crédito: 0 ponto quando as prestações chegam a esta parte da renda.' }),
  reserveMonths: Object.freeze({ label: 'Reserva de referência', unit: 'meses de despesas', indicator: 'Liquidez: 20 pontos com esta quantidade de meses em resgate imediato.' }),
  solvencyTarget: Object.freeze({ label: 'Solvência de referência', unit: 'relação ativos ÷ passivos', indicator: 'Solvência: 20 pontos com esta relação. Abaixo de 1, o alerta aparece de qualquer forma.' }),
  passiveYield: Object.freeze({ label: 'Hipótese de renda da carteira', unit: '% real ao ano', indicator: 'Origem da renda: renda que a carteira poderia gerar sem ser consumida. O artigo usa 5%; o Planejador Financeiro usa 4%, a mesma taxa do Legado no capítulo 11. É uma hipótese, não uma meta.' })
})

const isPercent = key => pulseReferenceLimits[key].unit === 'percent'
const inputNumber = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2, useGrouping: false })
const fieldId = key => `pulse-ref-${key}`

// Model value → text of the field: 0.25 → "25"; 1.3 → "1,3"; 6 → "6".
export function pulseReferenceInputValue(key, value) {
  return inputNumber.format(isPercent(key) ? Math.round(value * 1e6) / 1e4 : value)
}

// "De 5% a 60%", "De 1 a 24 meses", "De 1 a 2".
export function pulseReferenceRangeText(key) {
  const { min, max } = pulseReferenceLimits[key]
  if (isPercent(key)) return `De ${pulseReferenceInputValue(key, min)}% a ${pulseReferenceInputValue(key, max)}%`
  if (pulseReferenceLimits[key].unit === 'months') return `De ${inputNumber.format(min)} a ${inputNumber.format(max)} meses`
  return `De ${inputNumber.format(min)} a ${inputNumber.format(max)}`
}

const defaultText = key => `${pulseReferenceInputValue(key, pulseDefaults[key])}${isPercent(key) ? '%' : pulseReferenceLimits[key].unit === 'months' ? ' meses' : ''}`

// Text typed in pt-BR ("12,5", "12.5") → number; anything else → NaN.
export function parsePulseReferenceInput(text) {
  const clean = String(text ?? '').trim().replace(/\s|%/g, '')
  if (!/^\d+([.,]\d+)?$/.test(clean)) return Number.NaN
  return Number(clean.replace(',', '.'))
}

/**
 * Reads the five fields and validates them with validatePulseReferences.
 * Returns { references } (model units, percentages as fractions) or
 * { errors } with one message per invalid field.
 */
export function readPulseReferences(values) {
  const references = {}
  const empty = new Set()
  for (const key of pulseReferenceKeys) {
    const raw = String(values[key] ?? '').trim()
    const number = parsePulseReferenceInput(raw)
    if (!raw || !Number.isFinite(number)) empty.add(key)
    references[key] = Number.isFinite(number) ? (isPercent(key) ? Math.round(number * 1e4) / 1e6 : number) : Number.NaN
  }
  try {
    return { references: validatePulseReferences(references) }
  } catch (error) {
    if (!(error instanceof RangeError) || !error.fields) throw error
    const errors = {}
    for (const key of Object.keys(error.fields)) {
      errors[key] = empty.has(key)
        ? `Informe um número. ${pulseReferenceRangeText(key)}.`
        : `Fora dos limites. Use um valor ${pulseReferenceRangeText(key).replace(/^De/, 'de')}.`
    }
    return { errors }
  }
}

export function readPulseReferencesForm(form) {
  return readPulseReferences(Object.fromEntries(pulseReferenceKeys.map(key => [key, form.elements.namedItem(key)?.value ?? ''])))
}

// Per-field messages; the first invalid field gets the focus. Returns the count.
export function showPulseReferenceErrors(form, errors = {}) {
  let first = null
  for (const key of pulseReferenceKeys) {
    const input = form.elements.namedItem(key)
    const message = form.querySelector(`[data-pulse-reference-error="${key}"]`)
    if (!input || !message) continue
    const text = errors[key] || ''
    input.setAttribute('aria-invalid', text ? 'true' : 'false')
    message.textContent = text
    message.hidden = !text
    if (text && !first) first = input
  }
  const count = Object.keys(errors).length
  const summary = form.querySelector('[data-pulse-references-summary]')
  if (summary) {
    summary.hidden = !count
    summary.textContent = count ? `${count === 1 ? 'Um campo precisa de correção' : `${count} campos precisam de correção`}. Nada foi gravado.` : ''
  }
  first?.focus()
  return count
}

function field(key, value) {
  const definition = pulseReferenceFields[key]
  const id = fieldId(key)
  return `<div class="form-field pulse-reference-field">
    <label class="form-field__label" for="${id}">${escapeHtml(definition.label)} <span class="pulse-reference-field__unit">(${escapeHtml(definition.unit)})</span></label>
    <input id="${id}" name="${key}" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="${escapeHtml(pulseReferenceInputValue(key, value))}" aria-describedby="${id}-hint ${id}-error" aria-invalid="false" required />
    <small id="${id}-hint">${escapeHtml(pulseReferenceRangeText(key))}. Padrão: ${escapeHtml(defaultText(key))}. ${escapeHtml(definition.indicator)}</small>
    <small id="${id}-error" class="form-field__error" data-pulse-reference-error="${key}" hidden></small>
  </div>`
}

export function renderPulseReferencesForm({ open = false } = {}) {
  const { values, adjusted, adjustedKeys } = resolvePulseReferences(state.plan.pulseReferences)
  const inUse = adjusted
    ? `Em uso: referências ajustadas por você (${adjustedKeys.map(key => pulseReferenceFields[key].label.toLowerCase()).join(', ')}).`
    : 'Em uso: referências padrão.'
  return `<details class="disclosure pulse-references" id="${pulseReferencesId}" data-pulse-references-details ${open ? 'open' : ''}>
    <summary>Referências do Índice Pulso</summary>
    <form data-pulse-references novalidate aria-labelledby="pulse-references-title" aria-describedby="pulse-references-intro">
      <h3 id="pulse-references-title" class="sr-only">Referências do Índice Pulso</h3>
      <p id="pulse-references-intro">As referências do método Pulso (Michael Viriato, Folha de S.Paulo, 21/12/2026) são ilustrativas: o artigo pede ajuste por família e etapa de vida. Elas mudam só a pontuação da aba <a href="/panorama?aba=pulso" data-route>Pulso do Panorama</a>. Os valores medidos e os limites do Sumário executivo não mudam.</p>
      <p class="pulse-references__status" data-pulse-references-status>${escapeHtml(inUse)}</p>
      <p class="form-error" role="alert" data-pulse-references-summary hidden></p>
      <div class="form-grid form-grid--two">${pulseReferenceKeys.map(key => field(key, values[key])).join('')}</div>
      <div class="wizard-actions">
        <button class="button button--primary" type="submit">Salvar referências</button>
        <button class="button button--secondary" type="button" data-pulse-references-reset>Restaurar referências padrão</button>
      </div>
    </form>
  </details>`
}
