# Limite de despesas de 65%: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mostrar no Panorama quanto dos 65% da renda as despesas usam, o que explica o excesso, e avisar em Conferir o mês.

**Architecture:** Um módulo de domínio puro calcula tudo a partir dos meses do orçamento. O relatório o expõe como `report.spendingLimit`, e o aviso do Orçamento chama o mesmo módulo sem montar o relatório. A conta de base (`flowBasis`) sai de `financial-report.js` para ser compartilhada.

**Tech Stack:** JavaScript ESM sem framework, `node --test`, Playwright, CSS com tokens próprios.

**Spec:** [limite-despesas.md](limite-despesas.md)

## Global Constraints

- Node >= 24. Nenhuma dependência nova.
- Limite 0,65; "perto" a partir de 0,60. Comparações em centavos inteiros.
- Previdência fora; dívidas e consórcio dentro; todas as receitas contam.
- O bloco não entra no PDF nem em `chapterOrder`; o PDF segue em até 14 páginas.
- Nenhum limite ou indicador existente muda.
- Textos em pt-BR, sinal de menos U+2212, nomes digitados sempre escapados.
- Não rodar scripts que leem o banco finapp real.
- Trabalhar no branch `feat/limite-despesas`. Commits só com autorização do dono, terminando com `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. Realizado sem nenhum planejado: não dividir o excesso, mostrar os maiores gastos (Tarefa 1).
2. Uso de 65,01%: o texto não pode dizer "65% da renda, acima de 65%" (Tarefa 2).
3. Uso acima de 100%: a barra não pode vazar do trilho (Tarefa 2).
4. Categoria com nome contendo HTML (Tarefa 2).
5. Filtro de país ativo no Orçamento: não mostrar o aviso (Tarefa 3).

---

### Task 1: Cálculo do limite

**Files:**
- Create: `src/domain/spending-flow.js`, `src/domain/spending-limit.js`
- Modify: `src/domain/financial-report.js`, `package.json` (script `check`)
- Test: `tests/spending-limit.test.js`

**Interfaces:**
- Consumes: `buildBudgetMonths(state, months)` e `budgetExpenseCategories(period, type)`, já existentes.
- Produces:
  - `spending-flow.js`: `groupOf(categoryId, customCategories)` e `flowBasis(months, customCategories)`, movidas sem mudança.
  - `spending-limit.js`: `spendingLimitSettings = { limit: 0.65, near: 0.6 }`, congelado.
  - `analyzeSpendingLimit(months, { customCategories = [], today = new Date() })` → `SpendingLimit`.
  - `spendingLimitForState(state, { today = new Date() } = {})` → `SpendingLimit`. Monta os meses de janeiro a `state.cashFlow.referenceMonth`; sem mês válido, usa o de `today`.
  - `report.spendingLimit: SpendingLimit | null`.

`SpendingLimit`, com dinheiro na moeda do plano:

```js
{
  status,            // 'within' | 'near' | 'above' | 'over-income' | 'unavailable'
  basis,             // 'actual' | 'planned'
  months,            // ['2026-01', ...] usados na conta
  currentMonth,      // 'AAAA-MM' quando o mês de today está em months e basis é 'actual'; senão null
  income, consumption, debt,
  limitAmount,       // 65% da renda
  excess,            // consumption - limitAmount; negativo = folga
  usage,             // fração da renda; null se unavailable
  parts,             // { plan, spending, income } ou null
  over,              // [{ categoryId, category, planned, actual, excess, unplanned, enough }]
  below,             // { count, amount }, amount <= 0
  usageIfOverReturned, // uso se todas de `over` voltassem ao planejado; null sem parts
  largest            // [{ categoryId, category, amount, share }], até 5; share = parte da renda
}
```

- [ ] **Step 1: Escrever os testes que falham**

Montar os meses com itens sintéticos, como em `tests/financial-report.test.js` (`planned`, `actual`, `fixture`). Mês de referência `2026-10`, `today` em 2026-11-03.

```js
test('fronteiras em centavos', () => {
  // Um mês realizado, receita de 10.000; só a moradia muda.
  assert.equal(at(5999.99).status, 'within')
  assert.equal(at(6000).status, 'near')
  assert.equal(at(6500).status, 'near')
  assert.equal(at(6500.01).status, 'above')
  assert.equal(at(10000).status, 'above')
  assert.equal(at(10000.01).status, 'over-income')
})

test('o excesso fecha com as partes, e a parte de gastos com as categorias', () => {
  // Planejado: receita 10.000, moradia 5.000, lazer 1.600.
  // Realizado: receita 9.000, moradia 4.800, lazer 2.200, compras 300 sem plano.
  assert.equal(result.excess, 1450)
  assert.deepEqual(result.parts, { plan: 100, spending: 700, income: 650 })
  assert.deepEqual(result.over.map(row => [row.categoryId, row.excess, row.unplanned, row.enough]),
    [['leisure', 600, false, false], ['shopping', 300, true, false]])
  assert.deepEqual(result.below, { count: 1, amount: -200 })
})
```

Outros casos, um teste cada:
- uma categoria cujo desvio é igual ao excesso tem `enough: true`; um centavo a menos, `false`;
- previdência não muda `consumption` nem aparece em `over` ou `largest`, com `pensionMode` `external` e `cash-funded`;
- categoria `debt` e parcela de consórcio entram em `consumption` e `debt`;
- sem receita: `unavailable`, `usage: null`, `parts: null`;
- só planejado: `basis: 'planned'`, `parts: null`, `over: []`, `largest` ordenado;
- **realizado sem planejado de receita ou de despesa: `parts: null`, `over: []`, `largest` preenchido** (Review Focus 1);
- `today` em 2026-10-15 dá `currentMonth: '2026-10'`; em 2026-11-03, `null`;
- `report.spendingLimit.usage + report.cashFlow.savingsRate` é 1, com tolerância de 1e-9;
- `spendingLimitForState(state, { today })` é igual a `report.spendingLimit`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test tests/spending-limit.test.js`
Expected: FAIL, módulo `spending-limit.js` não encontrado.

- [ ] **Step 3: Mover `groupOf` e `flowBasis` para `spending-flow.js`** e importá-las em `financial-report.js`. Nenhuma mudança de comportamento.

- [ ] **Step 4: Implementar `spending-limit.js`**

Converter para centavos uma vez, no início. `limitAmount` = `Math.round(renda × 65 / 100)`, em centavos. A parte `income` é o resto (`excess − plan − spending`), para a soma fechar. Em `below`, `amount` também é o resto (`parts.spending − soma de over`). Planejado e realizado vêm só dos meses em `flow.months`. Com `parts: null`, `over` é `[]` e `below` é `{ count: 0, amount: 0 }`.

- [ ] **Step 5: Expor em `buildFinancialReport`** com `safeRun(errors, 'spendingLimit', () => analyzeSpendingLimit(ytdMonths, { customCategories, today }))`, ao lado de `pulse` no objeto final. Incluir os dois arquivos novos em `check`.

- [ ] **Step 6: Rodar os testes**

Run: `node --test tests/spending-limit.test.js tests/financial-report.test.js tests/pulse-index.test.js && npm run check`
Expected: PASS em todos.

- [ ] **Step 7: Commit** `feat(panorama): cálculo do limite de despesas de 65%`

---

### Task 2: Bloco no Panorama

**Files:**
- Create: `src/features/report/spending-limit-view.js`
- Modify: `src/features/report/report-view.js` (`panoramaTabs`, `blocks`, `blocksOutsideOrder`), `src/styles/report.css`, `package.json` (`check`), `scripts/check-report-print-browser.mjs`
- Test: `tests/spending-limit-view.test.js`

**Interfaces:**
- Consumes: `report.spendingLimit`; `statusBadge`, `emptyState` de `report-charts.js`; formatadores de `report-text.js`.
- Produces: `spendingLimitSection(report): string`; `spendingLimitUsageText(limit): string`, usado também na Tarefa 3; âncora `id="limite-despesas"`.

- [ ] **Step 1: Escrever os testes que falham**

```js
test('primeiro bloco de Fluxo e gastos, fora do PDF e da numeração', () => {
  assert.deepEqual(panoramaTabs.find(tab => tab.key === 'gastos').chapters, ['spendingLimit', 'cashFlow', 'spending'])
  assert.match(html, /<section class="[^"]*report-screen-only[^"]*"[^>]*id="limite-despesas"/)
  assert.ok(!report.chapterOrder.includes('spendingLimit'))
})

test('uso perto da fronteira não se contradiz', () => {
  assert.equal(spendingLimitUsageText({ usage: 0.71, status: 'above' }), '71% da renda')
  assert.equal(spendingLimitUsageText({ usage: 0.65001, status: 'above' }), 'pouco mais de 65% da renda')
})
```

Outros casos, um teste cada:
- cada estado traz o rótulo da spec, e só `over-income` usa o tom `risk`;
- `unavailable` traz "Sem receita no período. Cadastre as receitas para medir o limite." e nenhuma barra;
- uso de 140%: preenchimento da barra em 100% e texto "140% da renda" (Review Focus 3);
- parte negativa usa o rótulo de redução e sinal U+2212;
- `enough: true` gera "Voltar {categoria} ao planejado bastaria para ficar no limite."; sem nenhuma, "Nenhuma categoria cobre o excesso sozinha.";
- `parts: null` mostra os maiores gastos e "Peso não é excesso: o limite vale para o total.";
- avisos de mês em andamento, de um ou dois meses e de dívidas aparecem só nas suas condições;
- categoria `<img src=x>` sai escapada (Review Focus 4);
- com `withMaskedMoney(true, …)`, nenhum valor em dinheiro, e percentuais e nomes visíveis;
- nenhum `role="alert"`; a barra tem `aria-hidden="true"`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test tests/spending-limit-view.test.js`
Expected: FAIL, módulo não encontrado.

- [ ] **Step 3: Implementar `spendingLimitSection`** e registrá-la como `spendingLimit` em `blocks` e em `blocksOutsideOrder`, no padrão de `pulseSection`.

Textos fixos:

| Elemento | Texto |
|---|---|
| Título (h2) | Limite de despesas: 65% da renda |
| `within` / `near` | As despesas usam {uso}. Restam {folga} até o seu limite. |
| `above` | As despesas usam {uso}, {excesso} acima do seu limite. |
| `over-income` | As despesas passaram da renda: usam {uso}. |
| Base planejada | Pelo plano do ano. Ainda não há meses realizados completos. |
| Partes, positivas | O plano já passava do limite · Gastos acima do planejado · Renda abaixo da planejada |
| Partes, negativas | O plano ficava abaixo do limite · Gastos abaixo do planejado · Renda acima da planejada |
| Título das partes | De onde vem o excesso |
| Título das categorias | Categorias acima do planejado |
| Link | Ver categorias do orçamento → `/orcamento?aba=categorias` |

As partes aparecem só em `above` e `over-income`. Parte igual a zero não aparece. A nota de convivência e os avisos de base seguem a spec.

- [ ] **Step 4: CSS em `report.css`**, só com tokens existentes: trilho `--color-track`, marca em 65% com rótulo e hachura no trecho acima do limite. Abaixo de 480 px, linhas empilhadas.

- [ ] **Step 5: Ampliar `check-report-print-browser.mjs`**: o bloco é visível na aba `gastos` em 320, 768 e 1.440 px sem rolagem lateral, oculto na impressão, e o PDF tem no máximo 14 páginas.

- [ ] **Step 6: Rodar**

Run: `node --test tests/spending-limit-view.test.js tests/report-view.test.js && npm run test:report-browser`
Expected: PASS. Se um teste existente fixar a lista de blocos da aba, atualizar só essa lista.

- [ ] **Step 7: Commit** `feat(panorama): bloco do limite de despesas em Fluxo e gastos`

---

### Task 3: Aviso em Conferir o mês

**Files:**
- Modify: `src/features/cash-flow/month-check.js`, `src/features/cash-flow/cash-flow.js`, `src/styles/month-check.css`, `scripts/check-month-check-browser.mjs`
- Test: `tests/month-check-view.test.js`

**Interfaces:**
- Consumes: `spendingLimitForState(state, { today })`; `spendingLimitUsageText(limit)`.
- Produces: `renderMonthCheck(state, { today, spendingLimit = null })`. Quem chama passa `null` quando há filtro de país.

- [ ] **Step 1: Escrever os testes que falham**

```js
test('aviso do limite só acima dele, com valores visíveis', () => {
  const notice = (spendingLimit, patch) => renderMonthCheck(Object.assign(monthCheckState(), patch), { today, spendingLimit })
  const above = { status: 'above', usage: 0.71, basis: 'actual' }
  assert.match(text(notice(above)), /No ano, as despesas usam 71% da renda, acima do seu limite de 65%\. Ver o que pesa/)
  assert.match(notice(above), /href="\/panorama\?aba=gastos#limite-despesas" data-route/)
  for (const status of ['within', 'near', 'unavailable']) assert.doesNotMatch(notice({ ...above, status }), /data-spending-limit-notice/)
  assert.doesNotMatch(notice(above, { valuesHidden: true }), /data-spending-limit-notice/)
  assert.doesNotMatch(notice(null), /data-spending-limit-notice/)
})
```

Mais dois casos: base planejada começa com "Pelo plano do ano,"; em `renderBudgetEntries`, o aviso aparece sem filtro e some com o filtro de país ativo (Review Focus 5).

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test tests/month-check-view.test.js`
Expected: FAIL só nos casos novos.

- [ ] **Step 3: Implementar** o parágrafo `data-spending-limit-notice` logo abaixo da resposta do mês, com ícone `alertTriangle`. Em `cash-flow.js`, calcular com o `state` completo, nunca com `budgetCountryState(state)`. Um erro no cálculo não pode derrubar o Orçamento: nesse caso, passar `null`.

- [ ] **Step 4: Conferir a navegação**: em `check-month-check-browser.mjs`, clicar no link abre a aba Fluxo e gastos com o bloco visível. Se o roteador ignorar a âncora, basta a aba abrir, porque o bloco é o primeiro.

- [ ] **Step 5: Validar tudo**

Run: `npm run validate && npm run test:month-check-browser && npm run test:report-browser`
Expected: PASS em todos. Inspecionar capturas em 360 px e 1.440 px.

- [ ] **Step 6: Commit** `feat(orcamento): aviso do limite de despesas em Conferir o mês`
