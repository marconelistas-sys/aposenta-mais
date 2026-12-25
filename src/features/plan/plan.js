import { state } from '../../app/state.js'
import { projectRetirementWithSchedules } from '../../domain/retirement.js'
import { retirementContributionSchedules } from '../../domain/cash-flow.js'
import { escapeHtml, formatCurrency, formatPercent, privateCurrency } from '../../shared/formatters.js'
import { retirementTargetBasis, retirementTargetBridgeNote } from '../../shared/retirement-target.js'
import { withdrawalRuleReferenceYears } from '../../domain/retirement-target.js'
import { icon } from '../../shared/icons.js'
import { renderHorizonForm } from './horizon.js'
import { renderSpouseForm } from './spouse.js'
import { renderPulseReferencesForm } from './pulse-references.js'
import { renderMarketIndicatorsPanel } from './market-indicators.js'
import { marketInflationSummary } from '../../shared/market-indicators.js'
import { defaultReturnOrigin, portfolioReturnView, portfolioSourcesClause, rateHtml } from '../../shared/portfolio-return.js'

// Portfolio return (next year and long run) and the origin of the default return.
function returnAssumptions() {
  const view = portfolioReturnView(state.plan)
  const origin = defaultReturnOrigin(state.plan)
  const defaultRow = `<div data-plan-default-return><dt>${view ? 'Retorno padrão' : 'Retorno real padrão'}</dt><dd>${rateHtml(origin.rate)} <small>${origin.short}${view ? ', para investimentos sem taxa própria' : ''}</small></dd></div>`
  if (!view) return defaultRow
  return `<div data-plan-portfolio-return><dt>Retorno da carteira</dt><dd>${rateHtml(view.byYear[0].total)} em ${view.byYear[0].year} · ${rateHtml(view.longRun.total)} no longo prazo <small>real ao ano, ${portfolioSourcesClause(view)}</small></dd></div>${defaultRow}`
}

export function renderPlan() {
  const schedules = retirementContributionSchedules(
    state.cashFlow,
    state.currency,
    state.exchangeRates,
    state.customCategories
  )
  const result = projectRetirementWithSchedules(state.plan, schedules)
  const money = (value) => privateCurrency(value, state.valuesHidden, false, state.currency)
  const marketInflation = marketInflationSummary(state.plan, state.currency)

  return `
    <section class="page-heading page-heading--inner">
      <div>
        <p class="eyebrow">MEU PLANO</p>
        <h1>Transforme sua meta em um plano mensal.</h1>
        <p>Defina o aporte mensal do plano. O valor é salvo automaticamente e atualiza a projeção de renda na Visão geral.</p>
      </div>
      <a class="button button--primary" href="/simulacoes" data-route>
        Nova simulação ${icon('arrowRight', 18)}
      </a>
    </section>

    <section class="plan-overview">
      <article class="panel goal-card">
        <div class="panel__header">
          <div>
            <p class="eyebrow">META DE RENDA</p>
            <h2 class="money-value">${money(state.plan.targetMonthlyIncome)} <small>por mês</small></h2>
          </div>
          <div class="goal-card__icon">${icon('target', 23)}</div>
        </div>
        <div class="goal-progress-row">
          <span>Renda projetada</span>
          <strong class="money-value">${money(result.projectedMonthlyIncome)}</strong>
        </div>
        <div class="progress-track" role="progressbar" aria-label="Progresso da meta" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(Math.max(Math.round(result.progress * 100), 0), 100)}">
          <span style="width: ${Math.min(result.progress * 100, 100)}%"></span>
        </div>
        <p class="goal-card__caption">Você construiu ${formatPercent(result.progress)} do patrimônio necessário para essa renda. Eventos únicos do fluxo de caixa (compra de casa, faculdade etc.) já entram nesta projeção, no mês em que ocorrem.</p>
      </article>

      <article class="panel contribution-card">
        <div class="panel__header">
          <div>
            <p class="eyebrow">APORTE MENSAL</p>
            <h2>Ajuste o seu ritmo</h2>
          </div>
          <output class="contribution-output money-value" for="monthly-contribution">
            ${money(state.plan.monthlyContribution)}
          </output>
        </div>
        <label class="range-control-label" for="monthly-contribution">Aporte mensal do plano</label>
        <div class="range-label" aria-hidden="true">
          <span>${formatCurrency(500, false, state.currency)}</span>
          <span>${formatCurrency(4000, false, state.currency)}</span>
        </div>
        <input
          id="monthly-contribution"
          class="range-input"
          type="range"
          min="500"
          max="4000"
          step="50"
          value="${state.plan.monthlyContribution}"
          data-plan-contribution
          aria-describedby="plan-contribution-help"
          style="--range-progress: ${((state.plan.monthlyContribution - 500) / 3500) * 100}%"
        />
        <p id="plan-contribution-help" class="term-hint">Este valor representa novos investimentos mensais até a aposentadoria. Alterar o controle salva o aporte no plano${state.plan.investments.length ? ' e redistribui os aportes da Carteira na proporção atual. Se todos estiverem zerados, o valor vai para o primeiro investimento' : ''}. Não registra uma receita, despesa ou transferência realizada.</p>
        <div class="contribution-recommendation">
          ${icon('sparkles', 18)}
          <p>Para atingir a meta, o aporte mensal estimado é <strong>${formatCurrency(result.requiredMonthlyContribution, false, state.currency)}</strong>. O aporte fixo cadastrado é <strong>${formatCurrency(state.plan.monthlyContribution, false, state.currency)}</strong>, além de <strong>${formatCurrency(result.currentScheduledMonthlyContribution, false, state.currency)}</strong> em contribuições e eventos programados neste mês.</p>
        </div>
        <p class="contribution-impact" data-contribution-impact aria-live="polite">Arraste o controle para ver o efeito na sua renda projetada.</p>
      </article>
    </section>

    <section class="panel settings-card" aria-labelledby="contribution-scope-title">
      <h2 id="contribution-scope-title">Onde este aporte entra na projeção</h2>
      <div class="table-scroll" tabindex="0" role="region" aria-label="Efeito do aporte em cada tela">
        <table><thead><tr><th scope="col">Tela ou indicador</th><th scope="col">Como interpreta o aporte</th></tr></thead><tbody>
          <tr><th scope="row">Meu plano e renda na Visão geral</th><td>Usam o aporte fixo até a aposentadoria, junto do patrimônio, dos rendimentos e dos eventos programados. A renda estimada soma os benefícios previstos à retirada calculada sobre o patrimônio projetado.</td></tr>
          <tr><th scope="row">Simulações</th><td>Novas simulações começam com o aporte do plano. Você pode testar outro valor. Cenários já salvos mantêm seus próprios valores.</td></tr>
          <tr><th scope="row">Carteira</th><td>O controle altera o total dos aportes cadastrados por investimento. Esses valores são planos de investimento, não pagamentos confirmados.</td></tr>
          <tr><th scope="row">Receitas e despesas</th><td>O controle não cria lançamentos nem altera receitas, despesas ou saldo. Cadastre o orçamento nesta tela para avaliar quanto você pode investir.</td></tr>
          <tr><th scope="row">Avaliação anual, Projeção patrimonial, Riscos e Após a aposentadoria</th><td>Projetam o patrimônio a partir do orçamento cadastrado. O saldo de receitas menos despesas e metas aumenta ou reduz o patrimônio. O aporte fixo desta tela não é somado novamente.</td></tr>
        </tbody></table>
      </div>
      <p>A projeção com aporte fixo pressupõe que você consegue investir esse valor todos os meses. Ela não reduz o aporte automaticamente quando falta dinheiro no orçamento. A comparação “Limitado ao orçamento”, na Visão geral, calcula esse limite separadamente.</p>
      <p><a href="/orcamento?aba=resumo" data-route>Planejar meu mês</a> · <a href="/viabilidade" data-route>Conferir a avaliação anual</a></p>
    </section>

    <section class="plan-details-grid">
      <article class="panel timeline-card">
        <div class="panel__header">
          <div>
            <p class="eyebrow">JORNADA</p>
            <h2>Marcos do seu plano</h2>
          </div>
          ${icon('calendar', 21, 'panel__header-icon')}
        </div>
        <ol class="timeline">
          <li class="is-complete">
            <span>${icon('check', 16)}</span>
            <div><strong>Plano criado</strong><small>Patrimônio e renda inicial registrados</small></div>
            <time>2026</time>
          </li>
          <li>
            <span></span>
            <div><strong>Revisão anual do plano</strong><small>Confira saldos, aportes e rendimentos cadastrados</small></div>
            <time>${new Date().getFullYear() + 1}</time>
          </li>
          <li>
            <span></span>
            <div><strong>Meta de aposentadoria</strong><small>${state.plan.retirementMonth ? 'Mês confirmado' : `Previsão aos ${state.plan.retirementAge} anos`}</small></div>
            <time>${state.plan.retirementMonth || new Date().getFullYear() + state.plan.retirementAge - state.plan.currentAge}</time>
          </li>
        </ol>
      </article>

      <article class="panel assumptions-card">
        <div class="panel__header">
          <div>
            <p class="eyebrow">PREMISSAS</p>
            <h2>Base da projeção</h2>
          </div>
          ${icon('info', 21, 'panel__header-icon')}
        </div>
        <dl class="assumptions-list">
          ${returnAssumptions()}
          <div><dt>Inflação anual esperada</dt><dd>${marketInflation ? `${formatPercent(marketInflation.longRun)} <small>no longo prazo, de mercado</small>` : formatPercent(state.plan.annualInflation)}</dd></div>
          <div><dt>Taxa de retirada</dt><dd>${formatPercent(state.plan.annualWithdrawalRate)} <small>prudência da meta, para ${withdrawalRuleReferenceYears} anos</small></dd></div>
          <div><dt>Meta de patrimônio</dt><dd><span class="money-value">${money(result.targetAssets)}</span> <small data-retirement-target-basis>${escapeHtml(retirementTargetBasis(result, state.plan))}</small></dd></div>
          <div><dt>Benefício estimado</dt><dd class="money-value">${money(state.plan.expectedMonthlyBenefit)}</dd></div>
          ${state.plan.spouseEnabled ? `<div><dt>Previdência privada do cônjuge</dt><dd class="money-value">${money(state.plan.spouseExpectedMonthlyBenefit)}${retirementTargetBridgeNote(result) ? ` <small>(${escapeHtml(retirementTargetBridgeNote(result))})</small>` : ''}</dd></div><div><dt>Renda familiar estimada no benefício</dt><dd class="money-value">${money(result.householdExpectedMonthlyBenefit)}</dd></div>` : ''}
          <div><dt>Horizonte</dt><dd>${result.months / 12} anos</dd></div>
        </dl>
        <a class="button button--secondary button--full" href="/simulacoes" data-route>Testar outras premissas</a>
        <a class="text-link" href="/carteira" data-route>Revisar investimentos e rendimentos</a>
      </article>
    </section>

    ${renderMarketIndicatorsPanel()}

    <h2 class="plan-settings-title">Ajustes do plano</h2>
    <div class="plan-settings">
    <section class="panel settings-card"><h2>Planeje também os anos de aposentadoria</h2><p>A meta de acumulação não mostra sozinha quando o patrimônio pode acabar.</p><a class="button button--secondary" href="/apos-aposentadoria" data-route>Simular despesas e resgates após aposentar</a></section>
    <section class="panel settings-card">${renderHorizonForm()}</section>
    <section class="panel settings-card">${renderSpouseForm()}</section>
    <section class="panel settings-card">${renderPulseReferencesForm()}</section>
    </div>
  `
}
