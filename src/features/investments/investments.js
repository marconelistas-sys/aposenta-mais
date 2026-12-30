import { state } from '../../app/state.js'
import { closedInvestmentsSection, redemptionDialog, redemptionList } from './redemption.js'
import { renderPensionImport } from './pension-import.js'
import { renderLiquidity, liquidityLabels } from './liquidity.js'
import { retirementContributionSchedules } from '../../domain/cash-flow.js'
import { renderBalanceHistory } from '../../shared/balance-history-chart.js'
import { defaultPortfolioMonths, investmentsWithClosed, portfolioBalanceHistory, portfolioWindowRange, windowBalanceRows } from '../../domain/portfolio-balance-history.js'
import { activeCalculatedReturn, investmentCalculatedReturn, minimumWindowDays, returnModeOf } from '../../domain/calculated-return.js'
import { nominalToRealReturn, balanceCurrencyInflation, resolveInvestmentRealReturn, resolveGrossInvestmentRealReturn, investmentAccumulationFactors, investmentAnnualFee, investmentExposureShare } from '../../domain/investment-returns.js'
import { diagnosePortfolio } from '../../domain/portfolio-diagnostics.js'
import { allocationDimensions, defaultRebalanceBand, exposureDistribution, rebalanceAnalysis, regionLabels } from '../../domain/target-allocation.js'
import { currencies } from '../../shared/currencies.js'
import { cashFlowTimeline } from '../../domain/cash-flow-timeline.js'
import { projectRetirementWithSchedules, retirementMonths, scheduledContributionBalances } from '../../domain/retirement.js'
import { escapeHtml, formatMonth, formatPercent, percentInputValue, privateCurrency } from '../../shared/formatters.js'
import { currencySymbol } from '../../shared/currencies.js'
import { icon } from '../../shared/icons.js'
import { investmentBalanceCurrency, investmentNativeAmount, investmentNativeContribution, isForeignBalance } from '../../domain/investment-currency.js'
import { budgetReviewLink, fieldReviewLink } from '../../domain/review-targets.js'
import { activeMarketAssumptions, marketInflationPath, trajectoryRate } from '../../domain/market-assumptions.js'
import { formatMarketRate } from '../../shared/market-indicators.js'
import { marketSourceFor, returnSourceLimits } from '../../domain/portfolio-return.js'
import { defaultReturnOrigin, portfolioReturnView, rateHtml, rateTone, returnSourceHtml } from '../../shared/portfolio-return.js'

// Foreign balances show the native value first and the plan-currency equivalent below.
function foreignBalance(investment, planValue, nativeValue) {
  if (!isForeignBalance(investment, state.currency)) return privateCurrency(planValue, state.valuesHidden, false, state.currency)
  return `${privateCurrency(nativeValue, state.valuesHidden, false, investmentBalanceCurrency(investment, state.currency))}<small class="investment-converted">≈ ${privateCurrency(planValue, state.valuesHidden, false, state.currency)}</small>`
}
import { renderAssetAllocation } from '../../shared/asset-allocation.js'
import { classLabels } from '../../data/asset-classes.js'
export { classLabels } from '../../data/asset-classes.js'


const calculatedStatusText = (investment) => {
  const result = investmentCalculatedReturn(investment)
  const date = value => value.split('-').reverse().join('/')
  if (returnModeOf(investment) === 'manual') return 'Rendimento informado por você. O cálculo pelos saldos está desligado.'
  if (result.status === 'cash') return 'Conta bancária atualizada por extrato: as variações do saldo são entradas e saídas de dinheiro, sem rendimento a calcular. Usando a taxa informada ou a padrão do plano.'
  if (result.status === 'ok') return state.valuesHidden ? 'Calculado pelos saldos informados. Taxa oculta.' : `${preciseRate(result.nominal)} ao ano nominal, entre ${date(result.from)} e ${date(result.to)} (${result.days} dias), já líquido de custos.${result.estimated ? ' Inclui aportes estimados pelo valor mensal informado.' : ''}`
  if (result.status === 'insufficient') return `Intervalo de ${result.days} dias entre saldos é curto demais (mínimo ${minimumWindowDays}). Usando o rendimento informado por você.`
  if (result.status === 'implausible') return 'A variação entre saldos não parece rendimento, talvez haja aporte ou resgate sem registro. Usando o rendimento informado por você.'
  return 'Sem saldo anterior para comparar. Usando o rendimento informado por você como referência.'
}

const returnTypeLabels = {
  default: 'Padrão',
  real: 'Real',
  nominal: 'Nominal',
  cdi: '% do CDI',
  ipca: 'IPCA + taxa'
}

function schedules() {
  return retirementContributionSchedules(
    state.cashFlow,
    state.currency,
    state.exchangeRates,
    state.customCategories
  )
}

// Years of the market trajectories from the current year on. CDI and nominal
// returns vary in these years, so the comparisons keep one rate per year.
function marketTrajectoryYears() {
  const market = activeMarketAssumptions(state.plan)
  if (!market) return []
  const current = new Date().getUTCFullYear()
  const years = Object.values(market.byCurrency).flatMap(entry => [entry.inflation, entry.cdi].filter(Boolean).flatMap(path => Object.keys(path.years || {}).map(Number)))
  return [...new Set(years)].filter(year => year >= current).sort((left, right) => left - right)
}

export function planWithReturns(transform) {
  const marketYears = marketTrajectoryYears()
  return {
    ...state.plan,
    annualRealReturn: transform(state.plan.annualRealReturn),
    investments: (state.plan.investments || []).map((investment) => {
      const rows = new Map((investment.annualRealReturns || []).map(row => [row.year, transform(row.rate)]))
      if (['cdi', 'nominal'].includes(investment.returnType)) for (const year of marketYears) if (!rows.has(year)) rows.set(year, transform(resolveInvestmentRealReturn(investment, state.plan, year)))
      return {
        ...investment,
        returnType: 'real',
        returnValue: transform(resolveInvestmentRealReturn(investment, state.plan)),
        annualRealReturns: [...rows].map(([year, rate]) => ({ year, rate })).sort((left, right) => left.year - right.year),
        annualFee: 0,
        exposureCurrency: undefined,
        indexAnnualRate: null
      }
    })
  }
}

function portfolioReturn() {
  const investments = state.plan.investments || []
  if (investments.length === 0 || state.plan.currentAssets === 0) return state.plan.annualRealReturn
  return investments.reduce((total, investment) => (
    total + investment.amount * resolveInvestmentRealReturn(investment, state.plan, new Date().getUTCFullYear())
  ), 0) / state.plan.currentAssets
}


function projectionPeriod(months) {
  const years = Math.floor(months / 12), rest = Math.round(months % 12)
  return [years ? `${years} ${years === 1 ? 'ano' : 'anos'}` : '', rest ? `${rest} ${rest === 1 ? 'mês' : 'meses'}` : ''].filter(Boolean).join(' e ') || 'menos de um mês'
}

function preciseRate(value) {
  return `${(value * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }).replace('-', '−')}%`
}

// Real return with its sign and tone (negative is never neutral, zero never positive).
function toneRate(value) {
  return `<span class="rate-value" data-tone="${rateTone(value, 2)}">${preciseRate(value)}</span>`
}

function currencyTrendsPanel() {
  const trends = state.plan.currencyTrends
  const inflation = state.plan.inflationByCurrency
  const codes = Object.keys(currencies).filter(code => code !== state.currency)
  const inflationValue = code => inflation?.base === state.currency && Number.isFinite(inflation.rates?.[code]) ? Math.round(inflation.rates[code] * 1000) / 10 : ''
  const marketCodes = codes.filter(code => marketInflationPath(state.plan, code))
  const inflationField = code => {
    const path = marketInflationPath(state.plan, code)
    if (!path) return `<label class="form-field"><span class="form-field__label">${code} · Inflação anual esperada</span><span class="input-shell"><input type="number" name="inflation:${code}" min="-20" max="20" step="0.1" value="${inflationValue(code)}" placeholder="Do plano" /><span class="input-suffix">% a.a.</span></span></label>`
    return `<label class="form-field"><span class="form-field__label">${code} · Inflação anual esperada</span><span class="input-shell"><input type="number" name="inflation:${code}" value="${percentInputValue(path.longRun)}" readonly aria-describedby="inflation-${code}-market-help" /><span class="input-suffix">% a.a.</span></span><small id="inflation-${code}-market-help">De mercado, longo prazo. Os próximos anos seguem a trajetória dos bancos centrais.</small></label>`
  }
  const exposed = (state.plan.investments || []).filter(item => item.exposureCurrency && item.exposureCurrency !== state.currency)
  return `<form class="panel currency-trends" data-currency-trends-form>
    <div class="investment-assumptions__intro"><p class="eyebrow">CÂMBIO NA PROJEÇÃO</p><h2>Tendência cambial real, opcional</h2><p>Variação real ao ano de cada moeda contra ${state.currency}. Positivo significa que a moeda estrangeira ganha poder de compra. Aplica-se só à parcela exposta dos investimentos. ${exposed.length ? `${exposed.length} ${exposed.length === 1 ? 'investimento tem' : 'investimentos têm'} exposição externa.` : 'Nenhum investimento tem exposição externa cadastrada.'}</p></div>
    <div class="currency-trends__fields">${codes.map(code => `<label class="form-field"><span class="form-field__label">${code} · ${currencies[code].label}</span><span class="input-shell"><input type="number" name="trend:${code}" min="-20" max="20" step="0.1" value="${trends?.rates?.[code] ? Math.round(trends.rates[code] * 1000) / 10 : ''}" placeholder="0" /><span class="input-suffix">% a.a.</span></span></label>`).join('')}</div>
    <p class="form-context">Inflação anual esperada de cada moeda, opcional. Vale para investimentos com saldo nessa moeda e retorno nominal, e para receitas com valor fixo nessa moeda. No investimento, o retorno real passa a ser (1 + nominal) ÷ (1 + inflação da moeda) − 1. Na receita com valor fixo, a projeção desconta essa inflação a cada ano a partir do ano corrente. Vazio usa a inflação do plano.${marketCodes.length ? ` ${marketCodes.join(' e ')} ${marketCodes.length > 1 ? 'seguem' : 'segue'} a inflação de mercado e ${marketCodes.length > 1 ? 'ficam' : 'fica'} somente leitura. <a href="${escapeHtml(fieldReviewLink('/plano', 'inflationSource'))}" data-route>Para digitar sua inflação, escolha “Usar minhas premissas” em Meu plano</a>.` : ' O aplicativo não sugere esse valor.'}</p>
    <div class="currency-trends__fields">${codes.map(inflationField).join('')}</div>
    <div class="investment-form__actions"><button class="button button--secondary" type="submit">Salvar premissas de câmbio</button></div>
    <p class="result-disclaimer">Hipótese de planejamento, não previsão de câmbio. Trocar a moeda do plano apaga as tendências, porque elas deixam de fazer sentido. As inflações por moeda ficam guardadas. Retornos informados por ano não recebem o ajuste.</p>
  </form>`
}

// Plan inflation: read-only while it follows the market (BRL and CHF only).
function annualInflationField() {
  const path = marketInflationPath(state.plan, state.currency)
  if (!path) return `<label class="form-field">
        <span class="form-field__label">Inflação anual esperada</span>
        <span class="input-shell"><input type="number" name="annualInflation" value="${percentInputValue(state.plan.annualInflation)}" min="-99" max="100" step="0.1" required /><span class="input-suffix">%</span></span>
      </label>`
  const year = activeMarketAssumptions(state.plan).baseYear
  return `<label class="form-field">
        <span class="form-field__label">Inflação anual esperada</span>
        <span class="input-shell"><input type="number" name="annualInflation" value="${percentInputValue(path.longRun)}" readonly aria-describedby="annual-inflation-market-help" /><span class="input-suffix">%</span></span>
        <small id="annual-inflation-market-help">De mercado, longo prazo. Os próximos anos seguem a trajetória, de ${formatMarketRate(trajectoryRate(path, year), 2)} em ${year}. <a href="${escapeHtml(fieldReviewLink('/plano', 'inflationSource'))}" data-route>Para digitar sua inflação, escolha “Usar minhas premissas” em Meu plano</a>.</small>
      </label>`
}

// Default real return of the plan: derived from the portfolio or typed by the
// person. Same pattern as the inflation choice in Meu plano (market-indicators.js).
function defaultReturnSourceFieldset(origin) {
  const option = (value, label, help) => `<div class="market-source__option"><label><input type="radio" name="defaultReturnSource" value="${value}" data-default-return-source ${origin.source === value ? 'checked' : ''} aria-describedby="default-return-${value}-help" /> ${label}</label><small id="default-return-${value}-help">${help}</small></div>`
  return `<fieldset class="market-source investment-assumptions__source">
        <legend>Retorno real padrão do plano</legend>
        ${option('portfolio', 'Derivar da carteira (recomendado)', 'Média de longo prazo dos investimentos líquidos com taxa própria, ponderada pelo saldo. Acompanha a carteira e as premissas de mercado.')}
        ${option('manual', 'Informar manualmente', 'Você digita a taxa, que não muda com a carteira. O campo começa com o último valor.')}
      </fieldset>`
}

function defaultReturnHelp(origin) {
  const rate = formatMarketRate(origin.rate, 2)
  if (origin.kind === 'pending') return `Retorno padrão: ${rate} real. Nenhum investimento com saldo tem taxa própria para derivar o retorno da carteira, então vale o último valor salvo. Para digitar outra taxa, escolha “Informar manualmente”.`
  return `Retorno padrão: ${rate} real, ${escapeHtml(origin.detail)}. Para digitar outra taxa, escolha “Informar manualmente”.`
}

function defaultReturnField(origin) {
  if (origin.source === 'manual') return `<label class="form-field">
        <span class="form-field__label">Retorno real padrão</span>
        <span class="input-shell"><input type="number" name="defaultRealReturn" value="${percentInputValue(state.plan.annualRealReturn)}" min="-99" max="100" step="0.1" required /><span class="input-suffix">%</span></span>
      </label>`
  return `<label class="form-field">
        <span class="form-field__label">Retorno real padrão</span>
        <span class="input-shell"><input type="number" name="defaultRealReturn" value="${Number.isFinite(state.plan.annualRealReturn) ? Number((state.plan.annualRealReturn * 100).toFixed(2)) : ''}" readonly aria-describedby="default-return-help" /><span class="input-suffix">%</span></span>
      </label>`
}

// Optional source of the rate (contract, fund sheet, issuer page). Limits of the domain.
function returnSourceFieldset() {
  return `<fieldset class="investment-return-source-fields" data-return-source-fields>
            <legend>Fonte do rendimento, opcional</legend>
            <p class="form-context" id="return-source-help">Onde a taxa foi obtida: contrato, lâmina do fundo ou página do emissor. Sem fonte, CDI e taxas nominais em BRL ou CHF mostram a fonte do índice oficial.</p>
            <label class="form-field"><span class="form-field__label">Nome da fonte</span><span class="input-shell"><input name="returnSourceLabel" maxlength="${returnSourceLimits.label}" autocomplete="off" aria-describedby="return-source-help" /></span></label>
            <label class="form-field"><span class="form-field__label">Link da fonte</span><span class="input-shell"><input type="url" name="returnSourceUrl" maxlength="${returnSourceLimits.url}" placeholder="https://" autocomplete="off" inputmode="url" aria-describedby="return-source-url-help" /></span><small id="return-source-url-help">Só endereços que começam com https://.</small></label>
            <label class="form-field"><span class="form-field__label">Data da fonte</span><span class="input-shell"><input type="date" name="returnSourceAsOf" /></span></label>
            <label class="form-field"><span class="form-field__label">Observação</span><textarea name="returnSourceNote" rows="2" maxlength="${returnSourceLimits.note}" aria-describedby="return-source-note-help"></textarea><small id="return-source-note-help">Até ${returnSourceLimits.note} caracteres.</small></label>
          </fieldset>`
}

function cdiIndexHint() {
  const cdi = activeMarketAssumptions(state.plan)?.byCurrency?.BRL?.cdi
  if (!cdi) return 'Informe a referência que você escolheu. O sistema não busca a taxa automaticamente.'
  const year = activeMarketAssumptions(state.plan).baseYear
  return `Com as premissas de mercado, a projeção usa o CDI de cada ano: ${formatMarketRate(trajectoryRate(cdi, year), 2)} em ${year} até ${formatMarketRate(cdi.longRun, 2)} no longo prazo. Esta taxa fica guardada e vale no modo manual.`
}

function planWithoutFees() {
  return { ...state.plan, investments: (state.plan.investments || []).map(investment => ({ ...investment, annualFee: 0 })) }
}

const levelLabels = { risk: 'Risco', attention: 'Atenção', info: 'Informação', ok: 'Adequado' }

function portfolioDiagnostics() {
  const point = cashFlowTimeline(state, state.cashFlow.referenceMonth, 1)[0]
  const result = diagnosePortfolio(state.plan, {
    monthlyExpenses: point?.expenses || 0,
    baseCurrency: state.currency,
    yearsToRetirement: retirementMonths(state.plan) / 12,
    currency: state.currency
  })
  const { counts, findings } = result
  const summary = counts.risk + counts.attention === 0
    ? 'Nenhum ponto de risco ou atenção nas regras avaliadas.'
    : [counts.risk ? `${counts.risk} de risco` : '', counts.attention ? `${counts.attention} de atenção` : ''].filter(Boolean).join(' e ') + '.'
  return `<section class="panel portfolio-diagnostics" aria-labelledby="portfolio-diagnostics-title">
    <div class="panel__header">
      <div><p class="eyebrow">DIAGNÓSTICO</p><h2 id="portfolio-diagnostics-title">Saúde da carteira</h2><p class="portfolio-diagnostics__summary">${summary}</p></div>
      ${icon('shield', 21, 'panel__header-icon')}
    </div>
    <ul class="portfolio-diagnostics__list">
      ${findings.map(item => `<li class="portfolio-finding portfolio-finding--${item.level}">
        <span class="portfolio-finding__badge">${levelLabels[item.level]}</span>
        <div>
          <h3>${escapeHtml(item.title)}</h3>
          ${state.valuesHidden ? '<p>Detalhes ocultos enquanto os valores estão escondidos.</p>' : `<p>${escapeHtml(item.detail)}</p>`}
          ${item.action ? `<p class="portfolio-finding__action"><strong>O que fazer:</strong> ${escapeHtml(item.action)}${item.href ? ` <a href="${escapeHtml(item.href)}" data-route>${escapeHtml(item.linkLabel)}</a>` : ''}</p>` : ''}
        </div>
      </li>`).join('')}
    </ul>
    <p class="result-disclaimer">Regras educativas e fixas. Não substituem análise do seu perfil, tributação e objetivos por um profissional.</p>
  </section>`
}

export const allocationView = { dimension: 'class' }

function dimensionLabel(dimension, key) {
  if (dimension === 'class') return classLabels[key] || classLabels.other
  if (dimension === 'region') return regionLabels[key]
  return `${key} · ${currencies[key]?.label || key}`
}

const dimensionTitles = { class: 'Classe', currency: 'Moeda de exposição', region: 'Região' }

function targetAllocationPanel() {
  const target = state.plan.targetAllocation
  const dimension = allocationDimensions[allocationView.dimension] ? allocationView.dimension : 'class'
  const config = allocationDimensions[dimension]
  const percent = value => `${(value * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
  const points = value => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p.`
  const money = value => privateCurrency(value, state.valuesHidden, false, state.currency)
  const hide = text => state.valuesHidden ? 'Oculto' : text
  const analysis = target ? rebalanceAnalysis(state.plan, target, { dimension, baseCurrency: state.currency }) : null
  const distribution = exposureDistribution(state.plan, dimension, state.currency)
  const statusLabels = { within: 'Dentro da banda', above: 'Acima do alvo', below: 'Abaixo do alvo' }
  const tabs = `<div class="segmented-control" role="group" aria-label="Dimensão da alocação">${Object.keys(allocationDimensions).map(key => `<button type="button" class="${key === dimension ? 'is-active' : ''}" data-allocation-dimension="${key}" aria-pressed="${key === dimension}">${dimensionTitles[key]}${target?.[allocationDimensions[key].sharesKey] ? ' · com alvo' : ''}</button>`).join('')}</div>`
  const fieldset = key => {
    const item = allocationDimensions[key]
    const shares = target?.[item.sharesKey]
    return `<fieldset class="target-allocation-fieldset" data-target-dimension="${key}"><legend>${dimensionTitles[key]}${key === 'class' ? '' : ', opcional'}</legend><div class="target-allocation-inputs">${item.keys.map(option => `<label class="form-field"><span class="form-field__label">${dimensionLabel(key, option)}</span><span class="input-shell"><input type="number" name="target:${key}:${option}" min="0" max="100" step="1" value="${shares ? Math.round((shares[option] || 0) * 1000) / 10 : ''}" placeholder="0" /><span class="input-suffix">%</span></span></label>`).join('')}</div><p class="form-context" data-target-allocation-total aria-live="polite">${shares ? 'Soma atual: 100%.' : 'Deixe em branco para não usar este alvo.'}</p></fieldset>`
  }
  const form = `<form class="target-allocation-form" data-target-allocation-form>
    ${fieldset('class')}${fieldset('currency')}${fieldset('region')}
    <label class="form-field target-allocation-band"><span class="form-field__label">Banda de tolerância, para todos os alvos</span><span class="input-shell"><input type="number" name="targetBand" min="1" max="20" step="1" value="${Math.round((target?.band ?? defaultRebalanceBand) * 100)}" required /><span class="input-suffix">p.p.</span></span></label>
    <div class="investment-form__actions"><button class="button button--primary" type="submit">Salvar alocação-alvo</button>${target ? '<button class="button button--secondary" type="button" data-clear-target-allocation>Remover alvos</button>' : ''}</div>
  </form>`
  const label = dimensionTitles[dimension].toLowerCase()
  const table = analysis && analysis.total > 0 ? `<div class="table-scroll" role="region" tabindex="0" aria-label="Alocação atual e alvo por ${label}"><table class="target-allocation-table"><thead><tr><th scope="col">${dimensionTitles[dimension]}</th><th scope="col">Atual</th><th scope="col">Alvo</th><th scope="col">Desvio</th><th scope="col">Situação</th><th scope="col">Até o alvo</th><th scope="col">Próximos aportes por mês</th></tr></thead><tbody>${analysis.rows.map(row => `<tr data-status="${row.status}"><th scope="row">${dimensionLabel(dimension, row.key)}</th><td>${hide(percent(row.currentShare))}</td><td>${hide(percent(row.targetShare))}</td><td>${hide(points(row.deviation))}</td><td><span class="allocation-status allocation-status--${row.status}">${statusLabels[row.status]}</span></td><td><span class="money-value">${money(row.amountToTarget)}</span></td><td><span class="money-value">${money(row.monthlyContribution)}</span></td></tr>`).join('')}</tbody></table></div>
    <p class="portfolio-diagnostics__summary">${analysis.needsRebalance ? `${analysis.outsideCount} ${analysis.outsideCount === 1 ? 'item está' : 'itens estão'} fora da banda de ${points(analysis.band).replace('+', '')} ${analysis.monthsToCloseWithContributions ? `Direcionando todo o aporte mensal, a maior diferença fecha em cerca de ${analysis.monthsToCloseWithContributions} ${analysis.monthsToCloseWithContributions === 1 ? 'mês' : 'meses'}, sem vender.` : ''}` : `Tudo dentro da banda por ${label}. Mantenha os aportes na proporção do alvo.`}</p>`
    : distribution.length ? `<div class="table-scroll" role="region" tabindex="0" aria-label="Distribuição atual por ${label}"><table class="target-allocation-table"><thead><tr><th scope="col">${dimensionTitles[dimension]}</th><th scope="col">Atual</th><th scope="col">Saldo</th></tr></thead><tbody>${distribution.map(row => `<tr><th scope="row">${dimensionLabel(dimension, row.key)}</th><td>${hide(percent(row.share))}</td><td><span class="money-value">${money(row.amount)}</span></td></tr>`).join('')}</tbody></table></div><p class="portfolio-diagnostics__summary">Sem alvo por ${label}. Defina um alvo abaixo para ver desvios e a divisão dos aportes.</p>`
    : '<p>Cadastre investimentos para ver a distribuição.</p>'
  return `<section class="panel target-allocation" aria-labelledby="target-allocation-title">
    <div class="panel__header"><div><p class="eyebrow">REBALANCEAMENTO</p><h2 id="target-allocation-title">Alocação-alvo</h2><p class="portfolio-diagnostics__summary">Defina quanto quer por classe, moeda de exposição e região. O aplicativo mostra o desvio e direciona os próximos aportes antes de sugerir vendas.</p></div>${icon('target', 21, 'panel__header-icon')}</div>
    ${tabs}
    ${table}
    ${dimension === 'class' ? '' : '<p class="form-context">Investimentos sem moeda ou região informadas contam na moeda do plano e no mercado local. Edite cada investimento para corrigir.</p>'}
    <details class="disclosure" ${target || !distribution.length ? '' : 'open'}><summary>${target ? 'Editar alocação-alvo' : 'Definir alocação-alvo'}</summary>${form}</details>
    <p class="result-disclaimer">Regra de bandas: rebalanceie quando um item se afastar do alvo mais que a banda. Previdência e saldos com prazo podem não permitir resgate ou troca imediata. Vendas e câmbio podem gerar imposto e custos. Não é recomendação de investimento.</p>
  </section>`
}

function signedMoney(value) {
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${privateCurrency(Math.abs(value), state.valuesHidden, false, state.currency)}`
}

// Real return of a CDI or nominal investment that follows market assumptions:
// next year and long run. Null when the rate does not vary by year.
function marketReturnTrend(investment, resolve) {
  const market = activeMarketAssumptions(state.plan)
  if (!market) return null
  const code = investmentBalanceCurrency(investment, state.currency)
  if (investment.returnType === 'cdi' ? !market.byCurrency?.BRL?.cdi : investment.returnType !== 'nominal' || !marketInflationPath(state.plan, code)) return null
  const year = new Date().getUTCFullYear() + 1
  return { year, next: resolve(investment, state.plan, year), longRun: resolve(investment, state.plan) }
}

function trendText(trend) {
  const next = formatMarketRate(trend.next, 1), longRun = formatMarketRate(trend.longRun, 1)
  if (next === longRun) return `real de ${next} em ${trend.year} e no longo prazo`
  return `real de ${next} em ${trend.year}, ${trend.longRun < trend.next ? 'caindo' : 'subindo'} para ${longRun} no longo prazo`
}

function sourceDetail(investment, realReturn) {
  const trend = marketReturnTrend(investment, resolveGrossInvestmentRealReturn)
  if (trend && investment.returnType === 'cdi') return `${formatPercent(investment.returnValue)} do CDI: ${trendText(trend)} (CDI de mercado)`
  if (trend) {
    const code = investmentBalanceCurrency(investment, state.currency)
    return `${formatPercent(investment.returnValue)} nominal${isForeignBalance(investment, state.currency) ? ` em ${code}` : ''}: ${trendText(trend)} (inflação de mercado de ${code})`
  }
  if (investment.returnType === 'nominal') {
    if (!isForeignBalance(investment, state.currency)) return `${formatPercent(investment.returnValue)} nominal resulta em ${formatPercent(realReturn)} real`
    const code = investmentBalanceCurrency(investment, state.currency)
    const inflation = balanceCurrencyInflation(investment, state.plan)
    const used = inflation === null ? `com a inflação do plano de ${formatPercent(state.plan.annualInflation || 0)}` : `com inflação ${code} de ${formatPercent(inflation)}`
    return `${formatPercent(investment.returnValue)} nominal em ${code}, ${used}, resulta em ${formatPercent(realReturn)} real`
  }
  if (investment.returnType === 'cdi') {
    return `${formatPercent(investment.returnValue)} do CDI de ${formatPercent(investment.indexAnnualRate)} resulta em ${formatPercent(realReturn)} real`
  }
  if (investment.returnType === 'ipca') return `IPCA + ${formatPercent(investment.returnValue)}, equivalente a ${formatPercent(realReturn)} real`
  if (investment.returnType === 'real') return `${formatPercent(realReturn)} real informado neste investimento`
  return `${formatPercent(realReturn)} real, o retorno padrão do plano (${defaultReturnOrigin(state.plan).short})`
}

// Source of the rate of one investment: the one typed in the investment or,
// for CDI and nominal returns, the official index in use.
function investmentSourceItem(investment) {
  const returnSource = investment.returnSource || null
  return { returnSource, source: returnSource || marketSourceFor(state.plan, investment), usesDefault: investment.returnType === 'default' }
}

const brDate = value => value.split('-').reverse().join('/')

// Realized return of the whole portfolio, from the summed balance history.
// A rate and dates, so it stays visible with hidden values.
function realizedReturnText(realized) {
  if (realized?.status === 'ok') {
    const real = nominalToRealReturn(realized.nominal, Number(state.plan.annualInflation) || 0)
    return `${rateHtml(realized.nominal)} ao ano nominal, cerca de ${rateHtml(real)} real descontada a inflação do plano, de ${escapeHtml(brDate(realized.from))} a ${escapeHtml(brDate(realized.to))} (${realized.days} dias), já líquido de custos.${realized.estimated ? ' Parte dos aportes é estimada pelo aporte mensal declarado.' : ''}`
  }
  if (realized?.status === 'insufficient') return `Período de ${realized.days} dias entre saldos, curto demais para medir (mínimo ${minimumWindowDays}).`
  if (realized?.status === 'implausible') return 'A variação entre os saldos não parece rendimento. Provavelmente há aplicação ou resgate sem registro.'
  return 'Ainda sem saldos suficientes para medir.'
}

// Period of the "Evolução da carteira" chart, in months. A screen preference,
// kept in memory only: it never enters the saved plan.
export const portfolioEvolutionView = { months: defaultPortfolioMonths }

const shortMonth = value => `${value.slice(5, 7)}/${value.slice(0, 4)}`

// Chart of the panel for the chosen period. Also redrawn alone while the
// slider moves, so the slider itself is never replaced under the pointer.
export function portfolioEvolutionChart(view = portfolioBalanceHistory(investmentsWithClosed(state.plan), { currency: state.currency, exchangeRates: state.exchangeRates })) {
  const range = portfolioWindowRange(view.rows)
  const months = range ? Math.min(Math.max(Number(portfolioEvolutionView.months) || defaultPortfolioMonths, range.min), range.max) : null
  const rows = range && months < range.max ? windowBalanceRows(view.rows, months) : view.rows
  const label = !range ? '' : months >= range.max ? `Todo o histórico, desde ${shortMonth(view.rows[0].date)}` : months === 1 ? 'Último mês' : `Últimos ${months} meses`
  const chart = renderBalanceHistory(rows, { currency: state.currency, hidden: state.valuesHidden, label: 'Gráfico e dados da carteira', open: true, limit: Infinity, unit: 'datas', period: rows === view.rows ? null : rows[0].date })
  return { range, months, label, chart }
}

// Slider from the shortest period with two dates to the whole history.
function portfolioWindowControl({ range, months, label }) {
  if (!range) return ''
  return `<div class="chart-window" data-portfolio-window>
    <label for="portfolio-window" class="chart-window__label">Período</label>
    <output for="portfolio-window" class="chart-window__value" data-portfolio-window-value>${escapeHtml(label)}</output>
    <input id="portfolio-window" class="chart-window__range" type="range" min="${range.min}" max="${range.max}" step="1" value="${months}" aria-valuetext="${escapeHtml(label)}" data-portfolio-window-range>
    <div class="chart-window__ends" aria-hidden="true"><span>${range.min} ${range.min === 1 ? 'mês' : 'meses'}</span><span>Tudo</span></div>
  </div>`
}

// Panel "Evolução da carteira": every investment and account summed in the plan
// currency, balance and amount invested, and the realized return.
// docs/product/evolucao-carteira.md.
function portfolioEvolutionPanel() {
  const view = portfolioBalanceHistory(investmentsWithClosed(state.plan), { currency: state.currency, exchangeRates: state.exchangeRates })
  const header = `<div class="panel__header"><div><p class="eyebrow">EVOLUÇÃO</p><h2 id="portfolio-evolution-title">Evolução da carteira</h2><p class="portfolio-return__summary">Saldo de todos os investimentos e contas, na moeda do plano, e o valor aportado. A distância entre as linhas é o rendimento do período mostrado.</p></div>${icon('trendUp', 21, 'panel__header-icon')}</div>`
  if (!view.available) return `<section class="panel portfolio-evolution" aria-labelledby="portfolio-evolution-title" data-portfolio-evolution>${header}<p class="portfolio-return__empty">A evolução aparece quando houver saldos em duas datas. Informe ou importe saldos com data: extratos, previdência ou edição de cada investimento.</p></section>`
  const notes = [
    view.foreign.length ? `Valores em ${view.foreign.join(', ')} convertidos pelo câmbio de hoje em todas as datas. A variação cambial fica fora do rendimento.` : '',
    'Cada investimento entra no seu primeiro saldo e segue com o último valor até o próximo. Num investimento atualizado raramente, como uma previdência anual, o ganho do período aparece todo na data do saldo novo.',
    view.unmeasured ? 'Saldos sem medição (derivados de aplicações e resgates, ou sem data) entram como aporte, não como rendimento.' : '',
    'Contas bancárias atualizadas por extrato não rendem: as variações são entradas e saídas.'
  ].filter(Boolean)
  return `<section class="panel portfolio-evolution" aria-labelledby="portfolio-evolution-title" data-portfolio-evolution>
    ${header}
    <p class="portfolio-return__path" data-portfolio-realized><span class="portfolio-return__label">Rendimento realizado da carteira:</span> ${realizedReturnText(view.realized)}</p>
    ${(() => {
      const evolution = portfolioEvolutionChart(view)
      return `${portfolioWindowControl(evolution)}${evolution.chart}`
    })()}
    <ul class="portfolio-evolution__notes">${notes.map(note => `<li>${escapeHtml(note)}</li>`).join('')}</ul>
  </section>`
}

// Where each rate comes from, in words.
function rateOriginText(origin, year) {
  if (origin.kind === 'measured') return `Medido pelos saldos, de ${brDate(origin.from)} a ${brDate(origin.to)}${origin.estimated ? ', com aportes estimados' : ''}`
  if (origin.kind === 'year') return `Informado para ${year}`
  if (origin.kind === 'default') return 'Padrão do plano'
  if (origin.kind === 'official') return 'Taxa informada sobre índice oficial (CDI ou inflação)'
  return 'Taxa informada'
}

// Panel "Rendimento esperado da carteira". Rates and dates only: it stays
// complete with hidden values, except the share of the balance.
function portfolioReturnPanel() {
  const view = portfolioReturnView(state.plan)
  const origin = defaultReturnOrigin(state.plan)
  const defaultLine = `<p class="portfolio-return__default" data-portfolio-default-return>Retorno padrão do plano: ${rateHtml(origin.rate)} real ao ano, ${escapeHtml(origin.detail)}. Vale para investimentos sem taxa própria, o caixa acumulado e o desconto dos objetivos. A origem se escolhe em Premissas da carteira, no fim desta página.</p>`
  const header = `<div class="panel__header"><div><p class="eyebrow">RENDIMENTO</p><h2 id="portfolio-return-title">Rendimento esperado da carteira</h2><p class="portfolio-return__summary">Retorno real médio ao ano, ponderado pelo saldo, já descontados a inflação e os custos. Cada investimento usa o rendimento medido pelos seus saldos quando há histórico suficiente; senão, a taxa informada ou o índice oficial.</p></div>${icon('trendUp', 21, 'panel__header-icon')}</div>`
  if (!view) return `<section class="panel portfolio-return" aria-labelledby="portfolio-return-title" data-portfolio-return>${header}<p class="portfolio-return__empty">Cadastre investimentos com saldo para ver o rendimento da carteira e a fonte de cada taxa.</p>${defaultLine}</section>`
  const first = view.byYear[0], longRunYear = view.byYear.at(-1).year
  const cell = rate => rate === null ? '<td>Sem investimentos líquidos</td>' : `<td>${rateHtml(rate)}</td>`
  const table = `<div class="table-scroll" role="region" tabindex="0" aria-labelledby="portfolio-return-caption"><table class="market-table portfolio-return__table"><caption id="portfolio-return-caption">Retorno real médio, ponderado pelo saldo. Longo prazo: a partir de ${longRunYear}</caption><thead><tr><th scope="col">Investimentos</th><th scope="col">Em ${first.year}</th><th scope="col">Longo prazo</th></tr></thead><tbody><tr><th scope="row">Toda a carteira</th>${cell(first.total)}${cell(view.longRun.total)}</tr><tr><th scope="row">Só os líquidos</th>${cell(first.liquid)}${cell(view.longRun.liquid)}</tr></tbody></table></div>`
  const path = view.byYear.map((row, index) => `${index === view.byYear.length - 1 ? 'longo prazo' : row.year}: ${rateHtml(row.total)}`).join(' <span aria-hidden="true">·</span> ')
  const badge = view.marketBadge
  const dates = badge
    ? `${escapeHtml(badge.text)}${badge.stale ? ', desatualizadas' : ''}. CDI e inflação vêm do Banco Central do Brasil (Focus) e do Banco Nacional Suíço; as demais taxas, da fonte informada em cada investimento. <a href="${escapeHtml(fieldReviewLink('/plano', 'inflationSource'))}" data-route>Ver inflação e juros de mercado</a>`
    : `Sem premissas de mercado em uso: CDI e inflação seguem as taxas informadas nesta página. <a href="${escapeHtml(fieldReviewLink('/plano', 'inflationSource'))}" data-route>Ver inflação e juros de mercado</a>`
  const missing = view.items.filter(item => !item.source && !item.usesDefault).length
  const origins = `<details class="disclosure portfolio-return__origins" data-portfolio-return-origins><summary>Taxa de cada investimento e de onde ela vem</summary><div class="table-scroll" role="region" tabindex="0" aria-labelledby="portfolio-origins-caption"><table class="market-table"><caption id="portfolio-origins-caption">Retorno real ao ano de cada investimento e a origem da taxa em ${first.year}</caption><thead><tr><th scope="col">Investimento</th><th scope="col">Origem da taxa</th><th scope="col">Em ${first.year}</th><th scope="col">Longo prazo</th></tr></thead><tbody>${view.items.map(item => `<tr data-rate-origin="${escapeHtml(item.origin.kind)}"><th scope="row">${escapeHtml(item.name)}</th><td>${escapeHtml(rateOriginText(item.origin, first.year))}</td><td>${rateHtml(item.realReturn)}</td><td>${rateHtml(item.longRun)}</td></tr>`).join('')}</tbody></table></div></details>`
  const coverage = state.valuesHidden ? '' : `<p class="portfolio-return__dates" data-portfolio-measured-share>${formatPercent(view.measuredShare)} da carteira usa rendimento medido pelos saldos. O restante usa taxas informadas e índices oficiais.</p>`
  const realized = portfolioBalanceHistory(investmentsWithClosed(state.plan), { currency: state.currency, exchangeRates: state.exchangeRates }).realized
  const realizedLine = `<p class="portfolio-return__path" data-portfolio-return-realized><span class="portfolio-return__label">Para comparar, o realizado:</span> ${realizedReturnText(realized)} Veja em Evolução da carteira.</p>`
  return `<section class="panel portfolio-return" aria-labelledby="portfolio-return-title" data-portfolio-return>
    ${header}
    ${table}
    <p class="portfolio-return__path" data-portfolio-return-path><span class="portfolio-return__label">Trajetória da carteira toda:</span> ${path}.</p>
    ${coverage}
    ${origins}
    ${realizedLine}
    <p class="portfolio-return__dates" data-portfolio-return-dates>${dates}.</p>
    ${defaultLine}
    ${missing ? `<p class="portfolio-return__missing">${missing} ${missing === 1 ? 'investimento está' : 'investimentos estão'} sem fonte informada. Edite para registrar o contrato, a lâmina do fundo ou a página do emissor.</p>` : ''}
  </section>`
}

function investmentList() {
  const years = retirementMonths(state.plan) / 12
  const investments = state.plan.investments || []
  const scheduled = scheduledContributionBalances(state.plan, schedules(), retirementMonths(state.plan))
  if (investments.length === 0) {
    return `
      <div class="investment-empty">
        ${icon('wallet', 24)}
        <h3>Detalhe seu patrimônio atual</h3>
        <p>O primeiro investimento já começa com o patrimônio e o aporte do seu plano. Ajuste os valores antes de salvar.</p>
      </div>
    `
  }

  return `<div class="investment-list">
    ${investments.map((investment) => {
      const rate = resolveInvestmentRealReturn(investment, state.plan, new Date().getUTCFullYear())
      const trend = marketReturnTrend(investment, resolveInvestmentRealReturn)
      const rateText = trend ? `retorno real que varia por ano, de ${formatMarketRate(rate, 1)} em ${trend.year - 1} a ${formatMarketRate(trend.longRun, 1)} no longo prazo,` : `retorno real de ${preciseRate(rate)} ao ano`
      const months = years * 12
      const factors = investmentAccumulationFactors(investment, state.plan, months)
      const futureValue = investment.amount * factors.growth + investment.monthlyContribution * factors.contribution + (scheduled.find(item => item.investmentId === investment.id)?.assets || 0)
      const linked = state.cashFlow.items.filter(item => item.pensionInvestmentId === investment.id)
      const movements = state.cashFlow.items.filter(item => item.statementInternalTransfer && item.statementInvestmentId === investment.id).sort((left, right) => String(right.startDate).localeCompare(String(left.startDate)))
      const usesDefault = investment.returnType === 'default'
      const usesCalculated = Boolean(activeCalculatedReturn(investment))
      return `
        <article class="investment-card">
          <div class="investment-card__header">
            <div>
              <span>${escapeHtml(classLabels[investment.assetClass] || classLabels.other)}</span>
              <h3>${escapeHtml(investment.name)}</h3>
            </div>
            <span class="investment-rate-badge ${usesCalculated || usesDefault ? '' : 'is-specific'}">${usesCalculated ? 'Calculado' : returnTypeLabels[investment.returnType]}</span>
          </div>
          <dl>
            <div><dt>Data do saldo</dt><dd>${investment.balanceAsOf ? escapeHtml(investment.balanceAsOf.split('-').reverse().join('/')) : 'Não informada'}${investment.balanceSource === 'statement' ? ' · Atualizado pelo extrato' : ''}</dd></div>
            <div><dt>Saldo atual</dt><dd>${foreignBalance(investment, investment.amount, investmentNativeAmount(investment, state.currency))}</dd></div>
            <div><dt>Liquidez declarada</dt><dd>${liquidityLabels[investment.liquidity] || liquidityLabels.unknown}</dd></div>
            <div><dt>Ano previsto de liberação</dt><dd>${state.valuesHidden ? 'Oculto' : investment.liquidity === 'available' ? 'Já disponível' : state.plan.finappMethod?.releases?.find(row => row.investmentId === investment.id)?.year || 'Não informado'}</dd></div>
            <div><dt>Aporte mensal</dt><dd>${foreignBalance(investment, investment.monthlyContribution, investmentNativeContribution(investment, state.currency))}</dd></div>
            ${linked.length ? `<div><dt>Contribuições vinculadas no Orçamento</dt><dd>${linked.map(item => `<a href="${escapeHtml(budgetReviewLink(item.id, 'pensionInvestmentId'))}" data-route>${escapeHtml(item.description)}</a>`).join('<br>')}<small>Incluídas na projeção deste fundo. O aporte mensal acima é o aporte adicional da Carteira.</small></dd></div>` : ''}
            ${movements.length ? `<div data-investment-movements><dt>Aplicações e resgates no Orçamento</dt><dd>${movements.slice(0, 3).map(item => `${escapeHtml(item.startDate.split('-').reverse().join('/'))} · ${item.type === 'expense' ? 'Aplicação' : 'Resgate'} · ${privateCurrency(item.amount, state.valuesHidden, true, item.currency)}`).join('<br>')}${movements.length > 3 ? `<br>e mais ${movements.length - 3}` : ''}<small>Fora das receitas e despesas. Entram no saldo os posteriores ao último saldo informado manualmente ou por extrato de saldo.</small></dd></div>` : ''}
            ${redemptionList(investment)}
            <div><dt>Exposição</dt><dd>${escapeHtml(investment.exposureCurrency || state.currency)}${investment.exposureCurrency && investment.exposureCurrency !== state.currency && investmentExposureShare(investment) < 1 ? ` ${preciseRate(investmentExposureShare(investment))}` : ''} · ${regionLabels[investment.region] || regionLabels.domestic}</dd></div>
            <div><dt>Custo anual</dt><dd>${state.valuesHidden ? 'Oculto' : investmentAnnualFee(investment) ? preciseRate(investmentAnnualFee(investment)) : 'Não informado'}</dd></div>
            <div data-investment-calculated-return><dt>Rendimento calculado</dt><dd>${escapeHtml(calculatedStatusText(investment))}</dd></div>
            <div><dt>Retorno usado em ${new Date().getUTCFullYear()}</dt><dd>${state.valuesHidden ? 'Oculto' : `${toneRate(rate)} real ao ano`}</dd></div>
            <div data-investment-projection><dt>Projeção ${state.plan.retirementMonth ? `em ${escapeHtml(formatMonth(state.plan.retirementMonth))}` : 'na aposentadoria'}</dt><dd>${privateCurrency(futureValue, state.valuesHidden, false, state.currency)}<small>Não é o saldo de hoje. Saldo atual${investment.monthlyContribution ? ' e aporte mensal' : ''} com ${state.valuesHidden ? 'retorno real de taxa oculta' : rateText} por ${projectionPeriod(months)}${scheduled.some(item => item.investmentId === investment.id) ? ', mais as contribuições vinculadas no Orçamento' : ''}.</small></dd></div>
          </dl>
          ${investment.needsDetails ? '<p class="investment-needs-details" role="note"><strong>Completar detalhes.</strong> Criado a partir de um extrato. Edite para informar nome, classe, liquidez e retorno. Até lá, a projeção usa a taxa habitual do plano.</p>' : ''}
          <div class="investment-return-source"><p>${usesCalculated ? `Rendimento manual de referência: ${sourceDetail(investment, resolveGrossInvestmentRealReturn(investment, state.plan))}` : sourceDetail(investment, resolveGrossInvestmentRealReturn(investment, state.plan))}${investmentAnnualFee(investment) && !state.valuesHidden && !usesCalculated ? `, antes do custo anual de ${preciseRate(investmentAnnualFee(investment))}` : ''}</p><p class="investment-return-source__origin" data-investment-return-source>${returnSourceHtml(investmentSourceItem(investment))}</p></div>
          ${renderBalanceHistory(investment.balanceHistory, { currency: investment.currency || state.currency, hidden: state.valuesHidden })}
          ${investment.annualRealReturns?.length ? `<details class="disclosure"><summary>Retornos reais por ano (${investment.annualRealReturns.length})</summary>${state.valuesHidden ? '<p>Retornos ocultos.</p>' : `<dl>${investment.annualRealReturns.map(row => `<div><dt>${row.year}</dt><dd>${formatPercent(row.rate)}</dd></div>`).join('')}</dl>`}<p>Anos sem ajuste usam a taxa habitual deste investimento.</p></details>` : ''}
          <div class="investment-card__actions">
            <button class="button button--secondary" type="button" data-edit-investment="${escapeHtml(investment.id)}">Editar</button>
            ${investment.amount > 0 ? `<button class="button button--secondary" type="button" data-redeem-investment="${escapeHtml(investment.id)}">Resgatar</button>` : ''}
            <button class="text-button text-button--danger" type="button" data-remove-investment="${escapeHtml(investment.id)}">Excluir</button>
          </div>
        </article>
      `
    }).join('')}
  </div>`
}

function portfolioSection(investments) {
  return `<section class="panel investment-portfolio" aria-labelledby="investment-list-title">
      <div class="panel__header"><div><p class="eyebrow">SEUS DADOS</p><h2 id="investment-list-title">Investimentos cadastrados</h2></div><span class="step-badge">${investments.length}/30</span></div>
      ${investmentList()}
    </section>`
}

export function renderInvestments() {
  const investments = state.plan.investments || []
  const projection = projectRetirementWithSchedules(state.plan, schedules())
  const withoutReturn = projectRetirementWithSchedules(planWithReturns(() => 0), schedules())
  const lowerReturn = projectRetirementWithSchedules(planWithReturns((rate) => Math.max(rate - 0.01, -0.99)), schedules())
  const returnImpact = projection.projectedAssets - withoutReturn.projectedAssets
  const lowerImpact = lowerReturn.projectedAssets - projection.projectedAssets
  const hasTrends = Boolean(state.plan.currencyTrends) && investments.some(investment => investment.exposureCurrency && investment.exposureCurrency !== state.currency)
  const withoutTrends = hasTrends ? projectRetirementWithSchedules({ ...state.plan, currencyTrends: null }, schedules()) : null
  const hasFees = investments.some(investment => investmentAnnualFee(investment) > 0)
  const withoutFees = hasFees ? projectRetirementWithSchedules(planWithoutFees(), schedules()) : projection
  const feeImpact = withoutFees.projectedAssets - projection.projectedAssets
  const weightedFee = state.plan.currentAssets > 0 ? investments.reduce((total, investment) => total + investment.amount * investmentAnnualFee(investment), 0) / state.plan.currentAssets : 0
  const defaultRate = formatPercent(state.plan.annualRealReturn)
  const defaultOrigin = defaultReturnOrigin(state.plan)
  const firstInvestment = investments.length === 0
  const moneySymbol = currencySymbol(state.currency)

  return `
    <section class="page-heading page-heading--inner">
      <div>
        <p class="eyebrow">CARTEIRA</p>
        <h1>Cadastre o que forma seu patrimônio.</h1>
        <p>Compare rendimentos reais, nominais, CDI e IPCA sem misturar poder de compra.</p>
        <a class="back-link" href="/construir/patrimonio" data-route>${icon('arrowLeft', 16)}<span>Voltar ao passo a passo</span></a>
      </div>
      <a class="button button--secondary" href="/simulacoes" data-route>Comparar cenários</a>
    </section>

    <section class="investment-summary" aria-label="Resumo da carteira">
      <article class="panel"><i class="summary-glyph">${icon('pie', 20)}</i><span>Patrimônio cadastrado</span><strong>${privateCurrency(state.plan.currentAssets, state.valuesHidden, false, state.currency)}</strong><small>${investments.length} ${investments.length === 1 ? 'investimento' : 'investimentos'}</small></article>
      <article class="panel"><i class="summary-glyph">${icon('calendar', 20)}</i><span>Aportes mensais</span><strong>${privateCurrency(state.plan.monthlyContribution, state.valuesHidden, false, state.currency)}</strong><small>${state.valuesHidden ? 'Somados pela carteira' : `${privateCurrency(state.plan.monthlyContribution * 12, false, false, state.currency)}/ano, somados pela carteira`}</small></article>
      <article class="panel"><i class="summary-glyph">${icon('trendUp', 20)}</i><span>Retorno médio em ${new Date().getUTCFullYear()}</span><strong>${state.valuesHidden ? 'Oculto' : toneRate(portfolioReturn())}</strong><small>Real ao ano, líquido de custos, ponderado pelo saldo</small></article>
      <article class="panel"><i class="summary-glyph">${icon('percent', 20)}</i><span>Custo médio anual</span><strong>${state.valuesHidden ? 'Oculto' : hasFees ? preciseRate(weightedFee) : 'Não informado'}</strong><small>${hasFees && !state.valuesHidden ? `Reduz o patrimônio projetado em ${privateCurrency(feeImpact, false, false, state.currency)}` : 'Informe a taxa de cada produto'}</small></article>
    </section>

    ${portfolioEvolutionPanel()}

    ${portfolioReturnPanel()}

    ${portfolioDiagnostics()}

    <div class="investment-overview">

    <section class="panel investment-allocation" aria-label="Alocação da carteira por classe">
      <div class="panel__header"><div><p class="eyebrow">ONDE ATUAR</p><h2>Distribuição dos investimentos</h2></div>${icon('pie', 21, 'panel__header-icon')}</div>
      <p>Confira o peso de renda fixa, renda variável, caixa e das demais classes na carteira.</p>
      ${renderAssetAllocation(state)}
    </section>
    ${renderLiquidity()}
    </div>

    ${targetAllocationPanel()}

    ${renderPensionImport(state)}

    ${firstInvestment ? '' : portfolioSection(investments)}
    ${closedInvestmentsSection()}
    ${redemptionDialog}


    <section class="investment-layout">
      <form class="panel investment-form" data-investment-form>
        <input type="hidden" name="investmentId" value="" />
        <div class="panel__header">
          <div><p class="eyebrow">NOVO INVESTIMENTO</p><h2 data-investment-form-title>Qual investimento você quer adicionar?</h2></div>
          <span class="step-badge" data-investment-step-badge>1 de 2</span>
        </div>

        <fieldset class="investment-step" data-investment-step="1">
          <legend>Identificação e valores</legend>
          <label class="form-field">
            <span class="form-field__label">Nome para identificar</span>
            <span class="input-shell"><input name="investmentName" maxlength="60" autocomplete="off" required /></span>
            <small>Use um nome que você reconheça. Não informe número de conta.</small>
          </label>
          <div class="form-grid form-grid--two">
            <label class="form-field"><span class="form-field__label">Classe</span><span class="input-shell"><select name="assetClass" required>${Object.entries(classLabels).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></span></label>
            <label class="form-field"><span class="form-field__label">Moeda do saldo</span><span class="input-shell"><select name="investmentCurrency" data-investment-currency>${Object.values(currencies).map(currency => `<option value="${currency.code}" ${currency.code === state.currency ? 'selected' : ''}>${currency.code} · ${currency.label}</option>`).join('')}</select></span><small>A moeda em que o saldo está registrado, por exemplo CHF para um fundo de pensão suíço. Os totais são convertidos para ${state.currency}.</small></label>
            <label class="form-field"><span class="form-field__label">Saldo atual</span><span class="input-shell"><span class="input-prefix" data-investment-currency-prefix>${moneySymbol}</span><input type="number" name="investmentAmount" min="0" max="1000000000" step="0.01" value="${firstInvestment ? state.plan.currentAssets : ''}" required /></span></label>
          </div>
          <label class="form-field"><span class="form-field__label">Data do saldo</span><span class="input-shell"><input type="date" name="investmentBalanceAsOf" value="${new Date().toISOString().slice(0, 10)}" required /></span><small>A importação só atualiza automaticamente saldos com data mais recente que esta.</small></label>
          <label class="form-field"><span class="form-field__label">Liquidez declarada</span><span class="input-shell"><select name="liquidity" data-investment-liquidity><option value="unknown">Não informada</option><option value="available">Disponível para resgate</option><option value="restricted">Restrita ou com prazo</option></select></span><small>Disponível significa resgate em poucos dias, sem perda relevante.</small></label>
          <div class="form-grid form-grid--two">
            <label class="form-field"><span class="form-field__label">Moeda de exposição</span><span class="input-shell"><select name="exposureCurrency">${Object.values(currencies).map(currency => `<option value="${currency.code}" ${currency.code === state.currency ? 'selected' : ''}>${currency.code} · ${currency.label}</option>`).join('')}</select></span><small>A moeda que move o valor do investimento, não a moeda da conta.</small></label>
            <label class="form-field"><span class="form-field__label">Parcela exposta a essa moeda</span><span class="input-shell"><input type="number" name="exposureShare" min="0" max="100" step="1" value="100" /><span class="input-suffix">%</span></span><small>Exemplo: fundo com parte em dólar e o resto em real. Informe USD e a parte em dólar.</small></label>
            <label class="form-field"><span class="form-field__label">Região</span><span class="input-shell"><select name="region">${Object.entries(regionLabels).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></span><small>Global diversificado para fundos ou ETFs com vários países.</small></label>
          </div>
          <label class="form-field"><span class="form-field__label">Quanto você aporta por mês</span><span class="input-shell"><span class="input-prefix" data-investment-currency-prefix>${moneySymbol}</span><input type="number" name="investmentContribution" min="0" max="10000000" step="0.01" value="${firstInvestment ? state.plan.monthlyContribution : 0}" required /></span><small>Informe zero se você não faz novos aportes neste investimento.</small></label>
          <label class="form-field" data-investment-release-field hidden><span class="form-field__label">Ano previsto de liberação</span><span class="input-shell"><input type="number" name="investmentReleaseYear" min="${new Date().getUTCFullYear()}" max="2199" step="1" placeholder="Ex.: ${new Date().getUTCFullYear() + 2}" aria-describedby="investment-release-help" /></span><small id="investment-release-help">Para precatórios e outros saldos restritos, informe o ano em que espera receber ou resgatar. A projeção anual disponibiliza o saldo no fechamento desse ano, sem criar uma nova receita. Em branco, o saldo permanece restrito. Dia e mês ainda não são considerados. Este campo também aparece nas premissas de <a href="/viabilidade" data-route>avaliação anual</a>.</small></label>
          <label class="form-field" data-investment-pension-field hidden><span class="form-field__label">Data do primeiro aporte</span><span class="input-shell"><input type="date" name="investmentAcquiredAt" /></span><small>Usada para calcular a tabela regressiva de imposto sobre resgates nas premissas de <a href="/viabilidade" data-route>avaliação anual</a>. Sem data, o cálculo assume o pior caso (35%).</small></label>
          <button class="button button--primary button--full" type="button" data-next-investment-step>Continuar para rendimento</button>
        </fieldset>

        <fieldset class="investment-step" data-investment-step="2" hidden>
          <legend>Rendimento usado na projeção</legend>
          <label class="form-field">
            <span class="form-field__label">Origem do rendimento</span>
            <span class="input-shell"><select name="returnMode" required>
              <option value="calculated" selected>Calculado pelos saldos (recomendado)</option>
              <option value="manual">Informado por mim</option>
            </select></span>
            <small>O app compara o saldo atual com o anterior, descontando aportes e resgates. Precisa de saldos com pelo menos ${minimumWindowDays} dias de intervalo. Sem isso, usa o rendimento informado abaixo.</small>
          </label>
          <label class="form-field">
            <span class="form-field__label">Rendimento informado por mim (referência)</span>
            <span class="input-shell"><select name="returnType" required>
              <option value="default">Padrão do plano, ${defaultRate} real ao ano (${defaultOrigin.short})</option>
              <option value="real">Taxa real anual</option>
              <option value="nominal">Taxa nominal anual</option>
              <option value="cdi">Percentual do CDI</option>
              <option value="ipca">IPCA mais taxa real</option>
            </select></span>
            <small class="term-hint">CDI é a taxa de referência interbancária brasileira. IPCA é o índice oficial de inflação do Brasil.</small>
          </label>
          <label class="form-field" data-investment-return-field hidden>
            <span class="form-field__label" data-investment-return-label>Retorno anual</span>
            <span class="input-shell"><input type="number" name="investmentReturn" step="0.1" /><span class="input-suffix">%</span></span>
            <small data-investment-return-hint></small>
          </label>
          <label class="form-field" data-investment-index-field hidden>
            <span class="form-field__label">Taxa anual do CDI usada</span>
            <span class="input-shell"><input type="number" name="investmentIndexRate" min="0" max="100" step="0.1" /><span class="input-suffix">%</span></span>
            <small>${cdiIndexHint()}</small>
          </label>
          <label class="form-field">
            <span class="form-field__label">Custo anual do produto</span>
            <span class="input-shell"><input type="number" name="investmentAnnualFee" min="0" max="10" step="0.01" placeholder="Ex.: 0,5" /><span class="input-suffix">%</span></span>
            <small>Taxa de administração ou custo total ao ano. O custo reduz o retorno habitual. Retornos por ano informados abaixo já devem ser líquidos.</small>
          </label>
          <p class="form-context">Toda projeção usa retorno real. Taxas nominais e CDI são descontados pela inflação informada. Em IPCA + taxa, a parcela adicional já representa o retorno real.</p>
          <details class="disclosure"><summary>Ajustar retorno real por ano</summary>
            <label class="form-field"><span>Ano e retorno real (%)</span><textarea name="investmentAnnualReturns" rows="5" maxlength="6000" placeholder="2027: 4,5%&#10;2028: 3%" aria-describedby="annual-returns-help"></textarea></label>
            <p id="annual-returns-help">Uma linha por ano. O ajuste vale apenas no ano informado. Nos demais anos, usamos a taxa habitual acima. Remova a linha para voltar à taxa habitual. Atualizar retornos muda as projeções, sem alterar o saldo atual cadastrado.</p>
          </details>
          ${returnSourceFieldset()}
          <div class="investment-form__actions">
            <button class="button button--secondary" type="button" data-previous-investment-step>Voltar</button>
            <button class="button button--primary" type="submit" data-investment-submit>Adicionar à carteira</button>
          </div>
        </fieldset>
      </form>

      <aside class="panel investment-impact">
        <p class="eyebrow">IMPACTO DOS RENDIMENTOS</p><h2>O que muda na projeção</h2>
        <div class="impact-comparison">
          <div><span>Com os rendimentos cadastrados</span><strong>${privateCurrency(projection.projectedAssets, state.valuesHidden, false, state.currency)}</strong></div>
          <div><span>Sem rendimento real</span><strong>${privateCurrency(withoutReturn.projectedAssets, state.valuesHidden, false, state.currency)}</strong></div>
          <div><span>Se os rendimentos forem 1 ponto percentual menores</span><strong>${privateCurrency(lowerReturn.projectedAssets, state.valuesHidden, false, state.currency)}</strong></div>
          ${hasTrends ? `<div><span>Sem a tendência cambial</span><strong>${privateCurrency(withoutTrends.projectedAssets, state.valuesHidden, false, state.currency)}</strong></div>` : ''}
          ${hasFees ? `<div><span>Sem os custos anuais informados</span><strong>${privateCurrency(withoutFees.projectedAssets, state.valuesHidden, false, state.currency)}</strong></div>` : ''}
        </div>
        <p class="impact-callout">Efeito estimado dos rendimentos até os ${state.plan.retirementAge} anos: <strong>${signedMoney(returnImpact)}</strong>.</p>
        <p class="impact-sensitivity">Com 1 ponto percentual a menos por ano, a diferença estimada seria ${signedMoney(lowerImpact)}.</p>
        <p class="result-disclaimer">A renda mensal retirada do patrimônio usa outra regra: a meta de Meu plano, pela duração da aposentadoria e pela taxa de retirada de ${formatPercent(state.plan.annualWithdrawalRate)}. Rendimentos e indexadores podem variar.</p>
      </aside>
    </section>

    <form class="panel investment-assumptions" data-investment-assumptions-form>
      <div class="investment-assumptions__intro">
        <p class="eyebrow">PREMISSAS DA CARTEIRA</p>
        <h2 id="investment-assumptions-title">Defina a base das conversões</h2>
        <p>O retorno real padrão vale para investimentos sem taxa própria, o caixa acumulado e o desconto dos objetivos. A inflação converte taxas nominais e percentuais do CDI para valores de hoje.</p>
      </div>
      ${defaultReturnSourceFieldset(defaultOrigin)}
      ${defaultReturnField(defaultOrigin)}
      ${annualInflationField()}
      ${defaultOrigin.source === 'manual' || !marketInflationPath(state.plan, state.currency) ? '<button class="button button--secondary" type="submit">Salvar premissas</button>' : ''}
      ${defaultOrigin.source === 'manual' ? '' : `<p class="investment-assumptions__note" id="default-return-help">${defaultReturnHelp(defaultOrigin)}</p>`}
    </form>

    ${currencyTrendsPanel()}
    ${firstInvestment ? portfolioSection(investments) : ''}
  `
}
