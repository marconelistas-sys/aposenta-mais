# Saldo planejado do mês

Em Orçamento, a aba Saldo planejado responde quanto sobrará se as receitas e despesas planejadas forem cumpridas. Ela usa o mês e o país selecionados na página.

## Cálculo e filtros

Sobra prevista = receitas planejadas menos despesas e provisões planejadas.

Exemplo: receitas de R$ 5.000, despesas de R$ 3.500 e sobra de R$ 1.500. Ao selecionar Moradia, com despesa de R$ 2.000, a composição mostra impacto de menos R$ 2.000 e mantém a sobra total de R$ 1.500.

- País filtra toda a análise. A origem é o metadado do planejamento ou da conta, independentemente da moeda.
- Categoria filtra a composição e os lançamentos. O destaque mantém o resultado completo do país e mês.
- Valores anuais entram como provisões mensais, divididos por 12. Eventuais precisam de data.
- Metas anuais, calendário, consórcios, previdência e transferências seguem `buildMonthlyBudget`.
- Realizados e premissas da projeção patrimonial não alteram esta previsão.
- O saldo inicial da conta não entra. A sobra é resultado do orçamento, não saldo bancário nem disponibilidade hoje.
- O câmbio usa a moeda e as taxas operacionais atuais do aplicativo.
- Frações de centavo são distribuídas entre categorias e lançamentos, com desempate estável por identificador. Os valores operacionais brutos são preservados.

Sem receitas ou despesas planejadas, a tela identifica planejamento incompleto. Valores ocultos removem números, percentuais, detalhes e sinais do resultado.

O botão Revisar planejados abre a lista com o filtro Planejados e preserva o país selecionado. Planejar o mês abre um lançamento planejado com o mês e o país atuais.

## Validação

Revisões independentes de UI e planejamento financeiro orientaram os estados, os filtros e a reconciliação de centavos.

- `npm run validate`: verificações, testes e build.
- `npm run test:budget-planned-balance-browser`: fluxo completo, filtros, edição, privacidade, teclado e telas de 320, 390, 768 e 1440 pixels, com banco e perfil isolados.
- `npm run test:budget-browser` e `npm run test:budget-categories-browser`: regressão das abas existentes.

A distinção entre resultado mensal e fluxo de caixa segue os modelos de [orçamento mensal](https://files.consumerfinance.gov/f/documents/cfpb_well-being_monthly-budget.pdf) e [fluxo de caixa](https://www.consumerfinance.gov/documents/10038/cfpb_creating-cash-flow-budget_tool_2021-08.pdf) do CFPB.
