import { doublingTime, ruleOf72, requiredAnnualReturn, realAnnualReturn } from '../../domain/financial-learning.js'

const number = value => value === null ? 'Não calculável' : value.toLocaleString('pt-BR', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
const read = (form, name) => form.elements[name].value.trim() === '' ? NaN : Number(form.elements[name].value)
function timeResult(rate, periods) {
  const exact = doublingTime(rate, periods)
  if (exact === null) return '<p>Informe uma taxa maior que zero para calcular o prazo.</p>'
  return `<div><span>Pela regra dos 72</span><strong>${number(ruleOf72(rate))} anos</strong></div><div><span>Pelo modelo composto</span><strong>${number(exact)} anos</strong></div>`
}
function targetResult(years) {
  const rate = requiredAnnualReturn(years)
  return rate === null ? '<p>Informe um prazo maior que zero e compatível com o cálculo.</p>' : `<p>Para dobrar em ${number(years)} anos: <strong>${number(rate)}% ao ano</strong> de retorno efetivo constante.</p>`
}
function realResult(nominal, inflation) {
  const rate = realAnnualReturn(nominal, inflation)
  return rate === null ? '<p>Informe taxas válidas, maiores que −100%.</p>' : `<p>Retorno real: <strong>${number(rate)}% ao ano</strong>. ${rate < 0 ? 'O poder de compra diminui neste cenário.' : rate > 0 ? 'O poder de compra aumenta neste cenário.' : 'O poder de compra fica estável neste cenário.'}</p>`
}
export function bindFinancialLearning(root) {
  const update = event => {
    const form = event.target.closest('[data-learning-calculator]')
    if (!form) return
    if (event.type === 'submit') event.preventDefault()
    const kind = form.dataset.learningCalculator
    form.querySelector('[data-learning-result]').innerHTML = kind === 'time'
      ? timeResult(read(form, 'rate'), read(form, 'periods'))
      : kind === 'target' ? targetResult(read(form, 'years')) : realResult(read(form, 'nominal'), read(form, 'inflation'))
  }
  root.addEventListener('input', update)
  root.addEventListener('change', update)
  root.addEventListener('submit', update)
}
export function renderContent() {
  return `<section class="page-heading page-heading--inner"><div><p class="eyebrow">EDUCAÇÃO FINANCEIRA</p><h1>Aprender e calcular</h1><p>Entenda juros, inflação e o dinheiro que pode guardar. Teste hipóteses antes de ajustar seu plano.</p></div></section>
  <div class="learning-page">
    <section class="panel learning-panel" aria-labelledby="learning-72"><p class="eyebrow">REGRA DOS 72</p><h2 id="learning-72">Em quanto tempo o valor dobra?</h2><p>Divida 72 pela taxa anual em porcentagem. É uma aproximação. O modelo composto abaixo permite comparar o resultado exato sob as mesmas hipóteses.</p>
      <form data-learning-calculator="time" class="learning-calculator">
        <div class="learning-fields"><label>Taxa anual (%)<input name="rate" type="number" min="0.01" max="1000" step="any" value="10" required></label>
        <label>Tipo de taxa e capitalização<select name="periods" data-option-order="original"><option value="1">Taxa efetiva anual</option><option value="12">APR nominal, capitalização mensal</option><option value="365">APR nominal, capitalização diária (365 dias)</option></select></label></div>
        <div class="learning-results" data-learning-result aria-live="polite" aria-atomic="true">${timeResult(10, 1)}</div>
        <p class="learning-caption">Taxa constante, juros reinvestidos, sem aportes, saques, pagamentos, impostos ou tarifas. Um retorno de 10% é uma hipótese, não uma promessa.</p>
      </form>
      <details><summary>Como o cálculo funciona</summary><p>Taxa efetiva anual: prazo = ln(2) ÷ ln(1 + taxa ÷ 100). Para APR nominal: prazo = ln(2) ÷ [n × ln(1 + taxa ÷ 100 ÷ n)], com n capitalizações ao ano.</p><p>Com taxa zero ou negativa, o capital não dobra por crescimento. A regra perde precisão em taxas elevadas.</p></details>
    </section>
    <section class="panel learning-panel" aria-labelledby="learning-facts"><h2 id="learning-facts">Conferindo os exemplos da regra</h2><p>Os exemplos são aproximações. O cartão exige atenção ao tipo de taxa e à forma de capitalização.</p>
      <div class="learning-table-scroll" tabindex="0" role="region" aria-label="Comparação dos exemplos, role horizontalmente se necessário"><table class="learning-table"><caption>Resultados com taxas constantes</caption><thead><tr><th scope="col">Afirmação</th><th scope="col">Cálculo</th><th scope="col">Interpretação</th></tr></thead><tbody>
      <tr><th scope="row">Inflação de 3% reduz à metade em 24 anos</th><td>${number(doublingTime(3))} anos</td><td>Aproximadamente. Cai o poder de compra de um valor nominal parado, não o saldo da conta.</td></tr>
      <tr><th scope="row">Retorno de 10% dobra em 7 anos</th><td>${number(doublingTime(10))} anos</td><td>Aproximadamente. A própria regra dos 72 indica 7,20 anos.</td></tr>
      <tr><th scope="row">Para dobrar em 6 anos, preciso de 12%</th><td>${number(requiredAnnualReturn(6))}% ao ano</td><td>Aproximadamente. Essa é a taxa efetiva anual necessária sem novos aportes.</td></tr>
      <tr><th scope="row">Dívida a 24% dobra em 3 anos</th><td>${number(doublingTime(24))} anos, taxa efetiva<br>${number(doublingTime(24, 12))} anos, APR mensal</td><td>Depende do contrato. Pagamentos, novas compras, multas e tarifas alteram o prazo.</td></tr>
      </tbody></table></div>
    </section>
    <div class="learning-grid">
      <section class="panel learning-panel"><h2>Qual retorno seria necessário?</h2><form data-learning-calculator="target"><label>Prazo para dobrar (anos)<input type="number" name="years" min="0.01" max="1000" step="any" value="6" required></label><div class="learning-answer" data-learning-result aria-live="polite" aria-atomic="true">${targetResult(6)}</div></form><p>Taxa necessária = [2^(1/anos) − 1] × 100. Não indica que exista um investimento capaz de entregar esse resultado.</p></section>
      <section class="panel learning-panel"><h2>Quanto rende acima da inflação?</h2><form data-learning-calculator="real"><div class="learning-fields"><label>Retorno nominal anual (%)<input type="number" name="nominal" min="-99.99" max="1000" step="any" value="10" required></label><label>Inflação anual (%)<input type="number" name="inflation" min="-99.99" max="1000" step="any" value="3" required></label></div><div class="learning-answer" data-learning-result aria-live="polite" aria-atomic="true">${realResult(10, 3)}</div></form><p>Retorno real = [(1 + retorno) ÷ (1 + inflação) − 1]. Na fórmula, use taxas decimais. Considere a mesma moeda e o mesmo período, antes de impostos e custos.</p></section>
    </div>
    <section class="panel learning-panel"><h2>Transforme a conta em planejamento</h2><p>A poupança prevista parte da renda planejada menos as despesas planejadas. Separe país e moeda para entender onde existe sobra. Transferir entre contas próprias não cria renda. Reservas, dívidas e aportes já comprometidos também precisam caber no plano.</p><a class="button button--primary" href="/orcamento?aba=resumo" data-route>Revisar meu orçamento</a></section>
    <section class="panel learning-panel"><h2>Fontes e hipóteses</h2><ul><li><a href="https://www.investor.gov/additional-resources/information/youth/teachers-classroom-resources/what-compound-interest" target="_blank" rel="noopener noreferrer">Investor.gov: juros compostos e regra dos 72</a></li><li><a href="https://www.consumerfinance.gov/ask-cfpb/what-is-a-daily-periodic-rate-on-a-credit-card-en-46/" target="_blank" rel="noopener noreferrer">CFPB: APR e taxa periódica diária do cartão</a></li></ul><p>Exemplos revisados em 9 de dezembro de 2026. Os resultados usam fórmulas matemáticas e não dependem de cotações atuais. Contratos de crédito variam por instituição e país.</p></section>
  </div>`
}
