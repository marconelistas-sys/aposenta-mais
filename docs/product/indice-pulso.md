# Índice Pulso

Spec de 2026-12-22. Fonte do método: Michael Viriato, "Você sabe como está sua saúde financeira? Cinco indicadores para avaliá-la", Folha de S.Paulo, coluna De Grão em Grão, 21/12/2026.

Rótulos: [fato] verificado no código ou no artigo; [suposição] decisão sem dado; [validar] pede confirmação do dono; [decidido 2026-12-25] = decidido em 2026-12-25 pelo planejador financeiro; dono pode reverter.

Atualização de 2026-12-25: o dono decidiu que **o Pulso não entra no PDF** (H4 cancelada). O planejador financeiro fechou as perguntas sobre aposentado, renda sem trabalho, hipótese de renda e previdência restrita (seção "Decisões de 2026-12-25").

## Resumo

O Planejador Financeiro passa a mostrar o índice Pulso: cinco indicadores (Poupança, Uso do crédito, Liquidez, Solvência, Origem da renda), de 0 a 20 pontos cada, total de 0 a 100. A tela é uma aba nova do Panorama (`/panorama?aba=pulso`). Quatro indicadores reaproveitam números que o relatório já calcula. A Solvência usa o "Balanço dos objetivos" que o app já monta, acrescido dos bens. O Pulso fica só na tela: não entra no PDF (decisão do dono, 2026-12-25).

## Problema

- O dono leu o artigo e quer saber "onde está" com o método Pulso. [fato: pedido]
- O Panorama tem 11 indicadores com status ok/atenção/risco, mas nenhuma síntese. Também não mostra a origem da renda (quanto do custo de vida independe do trabalho). [fato: `reportIndicatorIds` em `financial-report.js`]
- O app já calcula, em telas diferentes, quase tudo o que o método pede. A taxa de poupança, a reserva e as parcelas estão no Sumário executivo. A cobertura "recursos ÷ compromissos" está em Objetivos e confiança. Falta juntar e pontuar. [fato]

## O método (conferido no PDF)

| Letra | Indicador | Razão | Pontos (limitados a [0, 20]) | Referência do artigo |
|---|---|---|---|---|
| P | Poupança | poupado no ano ÷ renda líquida do ano | `min(taxa / meta, 1) × 20` | meta 25% |
| U | Uso do crédito | prestações mensais ÷ renda líquida mensal | `20 × (1 − razão / 0,40)`; 20 sem dívidas | zera em 40% |
| L | Liquidez | resgate imediato ÷ despesas mensais (meses) | `min(meses / 6, 1) × 20` | 6 meses |
| S | Solvência | (ativos explícitos + implícitos) ÷ (passivos explícitos + implícitos) | `min(razão / 1,3, 1) × 20` | 1,3; abaixo de 1 é alerta |
| O | Origem da renda | (aplicações × 5% real ÷ 12) ÷ despesas mensais. No app: 4%, com benefícios e aluguéis (D2, D3) | `min(cobertura, 1) × 20` | 100% |

O artigo diz [fato]:
- as referências são ilustrativas e devem ser ajustadas por família e por etapa de vida;
- a composição revela mais do que o total;
- um total alto não deve esconder uma deficiência grave;
- um aposentado com patrimônio suficiente não precisa continuar poupando.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Lugar | Aba nova **Pulso** no Panorama, 2ª posição (`?aba=pulso`), logo depois de Resumo. 8 abas | O Panorama é a superfície de leitura [fato: `panorama-financeiro.md`]. É um diagnóstico de síntese e fica perto do Resumo |
| PDF | **O Pulso não entra no PDF**: nem capítulo, nem faixa na capa. A aba é `data-print-hidden`, como os links "Ajustar em". H4 cancelada | Decisão do dono em 2026-12-25. O PDF também segue no limite de 14 páginas [fato] |
| Total sem rótulo | O total aparece como número ("74,3 de 100"), sem faixa "bom/ruim" e sem cor de status | O artigo diz que 74,3 não significa saúde insatisfatória e não define faixas [fato] |
| Destaque | O componente de menor pontuação aparece destacado, com frase própria. Abaixo de 8 pontos (40% do máximo), recebe a marca "componente fraco" | Pedido explícito do artigo. O limite de 40% é [suposição] |
| Alerta de solvência | Razão S < 1 mostra alerta próprio, acima do total, qualquer que seja a pontuação | Artigo [fato]. Pela fórmula linear, S = 1,0 ainda vale 15,4 pontos. Sem o alerta, a insolvência ficaria escondida |
| Arredondamento | Pontos com 1 casa decimal (meio para cima). Total = soma dos pontos já arredondados, para as barras somarem o total na tela. Dinheiro segue a regra de 2 casas | Pontos não são valor monetário. No exemplo do artigo as duas somas dão 74,3 [fato: conta abaixo] |
| Sem dados | Indicador sem dados não vira 0 nem 20. O total vira "N de M pontos possíveis" e a escala "de 100" some. Cada indicador sem dados diz o que falta e onde cadastrar | Pedido do caderno de requisitos |
| Valores ocultos | Pontos, razões, meses e percentuais continuam visíveis. Valores em dinheiro (insumos, balanço ampliado) ficam mascarados | Mesmo padrão do Panorama: "only money is masked" [fato: `report-view.js:548`]. Razões não revelam valores |
| Moeda | Tudo na moeda do plano (`state.currency`). O filtro de país do Orçamento não se aplica: o Pulso é do domicílio inteiro | País é metadado de visão [fato: `budget-country.js`, `saldo-planejado.md`] |
| Taxa de desconto da Solvência | Taxa real do plano (`plan.annualRealReturn`), fluxos no fim de cada ano, como no Balanço dos objetivos | Mesma convenção do motor e da tela de Objetivos [fato: `goalsBalanceSheet`] |
| Hipótese da Origem | **4% real líquido ao ano** por padrão, rotulada "hipótese de renda da carteira". O valor do artigo (5%) fica no texto de ajuda e no teste golden. [decidido 2026-12-25] | Ver "Decisões de 2026-12-25", D3 |
| Aposentado | Na aposentadoria do domicílio, a Poupança "não se aplica" e o total passa a valer "de 80". [decidido 2026-12-25] | D1 |
| Renda sem trabalho | O numerador de O soma benefícios de aposentadoria e aluguéis planejados no mês. [decidido 2026-12-25] | D2 |
| Previdência restrita | Entra na base de O, como já entra na Solvência e no capítulo 11. [decidido 2026-12-25] | D4 |
| Edição | O Panorama não edita. As referências do Pulso são ajustadas em Meu plano (H5) | Regra do Panorama: "nenhuma edição dentro do Panorama" [fato] |
| Cálculo | Função pura nova em `src/domain/pulse-index.js`, chamada por `buildFinancialReport`, que devolve `report.pulse`. Não exige o Monte Carlo: aparece já no estado `partial` | Mesmo modelo serializável do relatório. O balanço ampliado é determinístico [fato: `goalsBalanceSheet` não usa os caminhos simulados] |

## Decisões de 2026-12-25 (planejador financeiro; dono pode reverter)

### D1. Aposentado: a Poupança sai do total

**Decisão:** na aposentadoria do domicílio, P fica "não se aplica" e o total passa a valer "de 80". Não há chave para mudar isso (a `savingsInRetirement` sai do spec).

**Por quê:** o artigo diz que um aposentado com patrimônio suficiente não precisa continuar poupando. Contar P daria 0 a quem vive de forma planejada do patrimônio e marcaria "Poupança" como componente mais fraco sem motivo. A Solvência e o alerta S < 1 já cobrem o caso de quem não tem patrimônio suficiente. Reescalar para 100 inflaria o total, por isso a escala fica "de 80".

**Regra:**

- Mês da aposentadoria do titular `holder`: `state.cashFlow.retirementMonth || state.plan.retirementMonth`. Sem nenhum dos dois, usa `retirementMonth(plan, today)` de `cash-flow-timeline.js`. A prioridade é a mesma de `finappViability` [fato].
- Mês da aposentadoria do cônjuge `spouse`: `spouseRetirementMonth(plan, today)`, só quando `plan.spouseEnabled`.
- O domicílio está aposentado quando `holder ≤ referenceMonth` e, havendo cônjuge, também `spouse ≤ referenceMonth`. Enquanto um dos dois trabalha, a renda do trabalho ainda pode virar patrimônio e P conta.
- Bordas:
  - `retirementMonth` lança erro ou não existe → não aposentado; P conta.
  - Cônjuge ativo sem mês de aposentadoria (`null`) → não aposentado.
- P aposentado:
  - status novo `not-applicable`, diferente de `unavailable`, com `points: null`;
  - a taxa de poupança aparece só como informação, em `details`;
  - P fica fora do componente mais fraco.
- Total: `possible = 20 × indicadores aplicáveis e disponíveis`.
  - Frase com todos os aplicáveis disponíveis: "Pulso {total} de 80. Na aposentadoria, a Poupança fica fora do total."
  - Se mais algum indicador estiver sem dados, vale a frase "N de M pontos possíveis".

### D2. Origem da renda soma benefícios e aluguéis em pagamento

**Decisão:** o numerador de O passa a ser renda da carteira + aposentadorias e benefícios + aluguéis, todos planejados no mês de referência.

**Por quê:** o artigo define O como "quanto de nosso padrão de vida conseguimos financiar independentemente do trabalho". Uma aposentadoria pública (INSS, AVS/AHV) ou o benefício do BVK já em pagamento é exatamente isso. Sem esses valores, um aposentado coberto pelo benefício teria O perto de 0. A soma é coerente com o capítulo 11, onde a renda garantida reduz a lacuna. Benefícios futuros não entram: eles já estão na Solvência, em valor presente (parcela C). No exemplo do artigo não há benefício, então o golden não muda.

**Regra:**

- `benefits` = soma de `referenceBudget.entries.planned` com `type === 'income'` e `categoryId === 'pension'`.
- `rents` = a mesma soma com `categoryId === 'rent-income'`.
- `portfolioIncome = capital × passiveYield ÷ 12`.
- `ratio = (portfolioIncome + benefits + rents) ÷ monthlyExpenses`, e `O = min(ratio, 1) × 20`.
- Ficam fora: `salary`, `business`, `investment-income` (duplicaria o rendimento da carteira), `refund` e `other-income`.
- Disponibilidade:
  - sem carteira e sem benefícios nem aluguéis → `no-portfolio`;
  - sem carteira, mas com benefícios ou aluguéis → calcula com `capital = 0`;
  - `monthlyExpenses ≤ 0` → `no-expenses`.
- `details` mostra as três parcelas separadas: `portfolioIncome`, `benefits` e `rents`.

### D3. Hipótese de renda: 4% real líquido por padrão

**Decisão:** `pulseDefaults.passiveYield = 0.04`. O valor continua ajustável de 2% a 8%. O valor do artigo fica guardado numa constante `pulseArticleReferences = { ...pulseDefaults, passiveYield: 0.05 }`, usada no teste golden e no texto de ajuda.

**Por quê:**

- O mede a renda que o patrimônio gera **sem ser consumido**. No capítulo 11, o cenário Legado ("o capital real nunca diminui") usa justamente 4% real líquido fixo (`retirementMultipleSettings.realRate`) [fato].
- Com 4%, e sem renda garantida, O = 100% exatamente quando a carteira alcança o capital do Legado (300 vezes o custo mensal). O Panorama passa a ter uma só hipótese de renda perpétua.
- O artigo chama os 5% de "capacidade hipotética" e diz que as referências são ilustrativas.
- Usar a taxa real do plano faria O depender do otimismo de cada plano.

**Efeito na tela:**

- O rótulo "referências do artigo" passa a "referências padrão". A ajuda de O diz: "o artigo usa 5%; o Planejador Financeiro usa 4%, a mesma taxa do Legado no capítulo 11".
- O botão de H5 vira "Restaurar referências padrão".

### D4. A previdência restrita (BVK, 2º pilar, PGBL/VGBL) entra na base de O

**Decisão:** a base de O continua `portfolioMetrics(...).total`, isto é, todos os investimentos, inclusive os de classe `pension` e os restritos.

**Por quê:** o artigo usa todas as "aplicações financeiras", não só as líquidas. O Pulso mede, em parte, o progresso até a independência financeira, e a previdência acumulada é a principal fonte dessa independência. A Solvência (parcela A, `openingFinancial`) e o capital atual do capital 11 (`metrics.total`) já a incluem [fato]. Tirá-la só de O deixaria o Panorama incoerente. A liquidez imediata já é medida em L, que exclui a previdência restrita.

**Borda (dupla contagem):** quando há benefício em pagamento (`benefits > 0`) e, ao mesmo tempo, algum investimento de classe `pension` com saldo, aparece a nota `pension-double-count`: "Há benefício de aposentadoria em pagamento e saldo de previdência na Carteira. Se o saldo já foi convertido no benefício, atualize-o na Carteira para não contar duas vezes." O link é `/carteira`. O app não liga o benefício ao investimento de origem, por isso a regra é uma nota, não uma exclusão automática [fato: `pensionInvestmentId` só existe nas contribuições].

## De onde vêm os números hoje

Data-base = mês de referência do Orçamento (`cashFlow.referenceMonth`), como todo o Panorama [fato].

| Ind. | Numerador | Denominador | Período | Fonte no código [fato] |
|---|---|---|---|---|
| P | Receita − consumo (necessidades + desejos + dívidas + outras). Aportes de previdência e o que sobra contam como poupança | Receitas | Janeiro até o mês de referência. Usa os meses **realizados** com receita e despesa registradas; sem nenhum, o **planejado** dos mesmos meses | `indicators.savingsRate.value` = `flow.savings / flow.income` (`flowBasis(ytdMonths)`, `financial-report.js:183, 254`) |
| U | Despesas planejadas do mês no grupo `debt` ou ligadas a compromisso `kind: 'debt'` | Receita planejada do mês | Mês de referência, **planejado** | `indicators.debtService.value` (`financial-report.js:296–307`) |
| L | Investimentos com liquidez `available` | Despesas previstas do mês, com parcelas e, no modo `cash-funded`, contribuições de previdência | Saldos atuais × despesa planejada do mês de referência | `indicators.emergencyReserve.value` = `summarizeLiquidity(...).available / monthlyExpenses`, com `monthlyExpenses = cashFlowTimeline(state, referenceMonth, 1)[0].expenses` (`financial-report.js:234, 284–295`) |
| S | Ativos ampliados (abaixo) | Passivos ampliados (abaixo) | Do ano corrente até a idade-alvo (`planningHorizon`) | `finappViability` + `goalsBalanceSheet` (`goals-planning.js:151`), exposto hoje em `report.retirement.balance` |
| O | `metrics.total` (soma de `plan.investments`, previdência incluída, D4) × 4% ÷ 12 (D3) + receitas planejadas do mês nas categorias `pension` (Aposentadoria e benefício) e `rent-income` (Aluguéis) (D2) | Mesmo `monthlyExpenses` de L | Saldos atuais × mês de referência | `portfolioMetrics(...).total` (já usado como `currentCapital` no capítulo 11); `referenceBudget.entries.planned` |

Consistência obrigatória: as razões de P, U e L do Pulso são **idênticas** aos valores do Sumário executivo. A tela não pode mostrar dois números diferentes para a mesma coisa. Só mudam a referência e a pontuação.

Referências do relatório × do Pulso. A diferença é aceita e fica explícita em cada cartão:

| Razão | Sumário executivo | Pulso (artigo) |
|---|---|---|
| Taxa de poupança | Ok a partir de 20% | Meta 25% |
| Parcelas sobre a receita | Ok até 36%, risco acima de 43% | Zera em 40% |
| Reserva | Ok a partir de 6 meses, risco abaixo de 3 | Referência 6 meses |

## Solvência: o balanço ampliado no app

O app já tem o balanço ampliado quase completo, no "Balanço dos objetivos" de Objetivos e confiança [fato: `goals.js:245`]. Ele compara "tudo o que você tem e vai receber" com "tudo o que pretende gastar até {ano}", a valores de hoje.

**Ativos ampliados** = A + B + C + D

| Parcela | Conteúdo | Campo [fato] |
|---|---|---|
| A. Explícitos financeiros | Carteira hoje, com previdência acumulada | `base.openingFinancial` |
| B. Explícitos não financeiros | Imóveis, veículos, outros bens e patrimônio restrito de consórcio no fim do ano corrente. Imóveis marcados fora da solvência ficam de fora | `base.rows[0].assets − base.rows[0].excludedRealEstateAssets` |
| C. Implícitos: capital humano e benefícios | Valor presente de todas as receitas futuras: salários, aposentadorias, benefícios e aluguéis | `balance.resources.income` = VP(`row.income`) |
| D. Implícitos: previdência creditada fora do caixa | Valor presente das contribuições de previdência creditadas fora do orçamento | `balance.resources.pension` = VP(`row.pensionCredits`) |

**Passivos ampliados** = E + F + G

| Parcela | Conteúdo | Campo [fato] |
|---|---|---|
| E. Custo de vida e compromissos | Valor presente das despesas até o horizonte, **com parcelas de dívidas e de consórcios** | `balance.commitments.living` |
| F. Objetivos | Valor presente das metas essenciais, importantes e desejáveis | `balance.commitments.essential + important + aspirational` |
| G. Legado mínimo | Valor presente do legado, se cadastrado | `balance.commitments.legacy` |

`S = (A + B + C + D) ÷ (E + F + G)`. Sem bens (B = 0), S é igual à cobertura do Balanço dos objetivos (`fundedRatio`). Isso é critério de teste.

Por que o saldo devedor não entra como passivo explícito: as parcelas já estão em E, porque `finappViability` monta os custos com `commitmentSchedules` [fato: `cash-flow.js:134`, `finapp-viability.js:98, 115`]. Somar o saldo duplicaria a dívida. O saldo devedor aparece na tela como informação, fora da razão.

Limitações declaradas (texto curto na tela, abaixo do balanço):
1. **Taxa de desconto.** Ativos e passivos usam a taxa real do plano. A razão muda com a taxa. A sensibilidade fica fora de escopo. [suposição: a variação é pequena porque os dois lados são descontados; validar com um caso real]
2. **Horizonte finito.** Despesas e receitas param na idade-alvo; os bens contam pelo valor de hoje. Parcelas que vencem depois do horizonte não entram.
3. **Imóvel com aluguel.** Um imóvel alugado conta duas vezes: o valor do bem em B e o aluguel futuro em C. Um imóvel próprio entra em B, mas o aluguel que ele poupa não está em E. A chave que já existe, "imóveis na solvência" (`includeRealEstateInSolvency`, `includeInSolvency`), permite tirá-lo da conta. [validar]
4. **Ano corrente inteiro.** A primeira linha da projeção soma o ano civil todo, inclusive meses já passados. O efeito aparece nos dois lados. [fato: `finapp-viability.js:104`]
5. **Câmbio.** S usa o câmbio da avaliação anual (`finappExchangeRates`, que pode ter estresse de CHF). L e O usam o câmbio atual. A razão S é internamente coerente.
6. **Premissas pendentes.** Com `base.pendingIssues`, S aparece com o aviso "a projeção tem N pendências" e link para Viabilidade.

Se a projeção falhar (`base` nulo, sem aposentadoria no horizonte, E + F + G = 0), S fica **sem dados**.

## Referências e onde ficam

Padrões em `pulseDefaults` (novo, congelado, em `pulse-index.js`), como `retirementMultipleSettings`. O ajuste do usuário fica em `plan.pulseReferences`, sanitizado em `state-storage.js` ao lado de `legacyGoal` [fato: padrão de `sanitizeLegacyGoal`, `state-storage.js:274`] e salvo com `saveState({ wealth: false })`. Viaja junto com o plano no exportar/importar e na cópia do Supabase. Campo ausente ou inválido = padrão. Não há migração.

| Chave | Padrão | Ajustável | Limites | Por quê |
|---|---|---|---|---|
| `savingsTarget` | 25% | Sim | 5% a 60% | Muda com a etapa de vida (artigo) |
| `debtZeroAt` | 40% | Sim | 20% a 60% | Tolerância a dívida varia por família |
| `reserveMonths` | 6 | Sim | 1 a 24 | Renda variável pede mais meses |
| `solvencyTarget` | 1,3 | Sim | 1,0 a 2,0 | Margem de segurança desejada |
| `passiveYield` | 4% real líquido (artigo: 5%) | Sim | 2% a 8% | É hipótese de renda, não meta. Igual à taxa do Legado no capítulo 11. [decidido 2026-12-25] |

A chave `savingsInRetirement` saiu do spec: a regra do aposentado é fixa (D1). [decidido 2026-12-25]

A tela mostra "referências padrão" quando todos os valores são os padrões, e "referências ajustadas" com a lista quando não são.

## Casos de borda

| Caso | Comportamento |
|---|---|
| Sem receita no período | P sem dados ("Cadastre as receitas para medir a poupança"). U: sem parcelas = 20; com parcelas e receita 0 = 0, com a frase "há parcelas e nenhuma receita no mês" |
| Orçamento do mês vazio (sem receitas nem despesas planejadas) | U sem dados (não vira 20) |
| Sem despesas no mês | L e O sem dados (nunca 20 por divisão por zero) |
| Sem dívidas | U = 20, frase "Sem parcelas de dívida no mês de referência" |
| Carteira não detalhada (`plan.investments` vazio) | L sem dados, com link para Carteira. Mesma regra de `emergencyReserve` [fato]. O fica sem dados só se também não houver benefícios nem aluguéis no mês (D2) |
| Benefício em pagamento e saldo de previdência na Carteira | O soma os dois e mostra a nota `pension-double-count` (D4) |
| Liquidez não informada em parte da carteira | L conta só o `available`, com a nota "{share} da carteira sem liquidez informada; a reserva pode estar subestimada" |
| Saldos com mais de 90 dias | Nota com link para Carteira (regra `staleBalanceDays` [fato]) |
| Poupança negativa | P = 0. A frase mostra a taxa com sinal |
| Razão acima da referência | 20 pontos. A razão real aparece (ex.: "10,4 meses") |
| Projeção indisponível ou objetivos com erro | S sem dados. Os outros quatro aparecem |
| Valores ocultos | Pontos e razões visíveis; dinheiro mascarado. O Pulso não entra no PDF |
| Aposentado (domicílio inteiro, D1) | P "não se aplica", fora do total e do componente mais fraco; total "de 80". O soma benefícios e aluguéis (D2). [decidido 2026-12-25] |
| Titular aposentado e cônjuge trabalhando | P conta normalmente (D1) |
| Receitas em "Rendimentos" | Inflam P e C. A projeção já alerta para esse caso [fato: `finapp-viability.js:155`]. O Pulso repete o aviso quando houver |
| Plano de demonstração | Calcula normalmente, com o selo "Dados de demonstração" |
| Receita bruta cadastrada | O app não sabe se a receita é líquida. O texto diz "receitas cadastradas". [suposição: o dono cadastra o líquido] |

## Tela (insumos para o agente de UI)

- Cabeçalho da aba: título "Pulso da saúde financeira", fonte do método numa linha e "Ajustar em" / "Simular em".
  - Ajustar em: Orçamento, Calendário e dívidas, Carteira, Patrimônio, Objetivos e confiança, Meu plano (referências do Pulso).
  - Simular em: Viabilidade do plano.
- Ordem de leitura:
  1. alerta de solvência, se houver;
  2. composição: 5 barras horizontais de 0 a 20, na ordem P-U-L-S-O, cada uma com pontos, razão e referência;
  3. destaque do componente mais fraco;
  4. total;
  5. detalhe de cada indicador;
  6. balanço ampliado.
- O total fica visível, mas menor que a composição. Sem mostrador circular nem semáforo no total.
- Barras com texto: o rótulo e os pontos são escritos, não dependem só da cor. Há uma tabela equivalente para leitor de tela.
- Detalhe por indicador: insumos (dinheiro mascarável), período e base (realizado ou planejado, N meses) e link para a tela de cadastro.
- Balanço ampliado: duas colunas (A a D × E a G), com as limitações em nota curta.
- 360 px: sem rolagem horizontal da página. A barra de 8 abas rola dentro de si e a aba ativa fica visível [fato: `.page-tabs`].

## Textos de leitura

Regras: frases curtas, sem "deve", "recomendamos", "invista", nomes de produtos ou juízo sobre a pessoa. Descrevem, não prescrevem.

| Item | Frase |
|---|---|
| P | "Poupança: quanto da renda do ano virou patrimônio. Foram {taxa}; a referência do Pulso é {meta}." |
| U | "Uso do crédito: quanto da renda do mês vai para prestações. Hoje, {taxa}; com {limite} ou mais, o indicador zera." |
| L | "Liquidez: por quantos meses o dinheiro de resgate imediato paga as despesas sem renda. Hoje, {meses} meses; a referência é {ref}." |
| S | "Solvência: se tudo o que você tem e vai receber, em valores de hoje, cobre o que pretende gastar até os {idade} anos. A relação é {razão}; a referência é {ref}." |
| O | "Origem da renda: quanto do custo de vida já é pago sem depender do trabalho. Hoje, {pct} das despesas." |
| Mais fraco | "O componente mais fraco é {nome}, com {pts} de 20. Um total alto não compensa um componente fraco." |
| Alerta S < 1 | "Solvência abaixo de 1: os recursos atuais e futuros projetados não cobrem os compromissos assumidos. O alerta vale qualquer que seja o total." |
| Total | "Pulso {total} de 100. A composição diz mais que o total: famílias com o mesmo Pulso podem estar em situações bem diferentes." |
| Total parcial | "{total} de {possíveis} pontos possíveis. {n} indicador(es) sem dados ficam fora da conta." |
| P na aposentadoria | "Na aposentadoria, poupar deixa de ser referência. A Poupança fica fora do total." |
| Total na aposentadoria | "Pulso {total} de 80. Na aposentadoria, a Poupança fica fora do total." |
| O com benefícios | "Origem da renda: quanto do custo de vida já é pago sem depender do trabalho. Hoje, {pct} das despesas: carteira {a}, aposentadorias e benefícios {b}, aluguéis {c}." |
| Ajuda da hipótese de O | "Renda que a carteira poderia gerar sem ser consumida: 4% real ao ano, a mesma taxa do Legado no capítulo 11. O artigo usa 5%." |
| Aviso | "Referências ilustrativas do método Pulso (Michael Viriato, Folha, 21/12/2026), adaptadas pelo Planejador Financeiro e ajustáveis em Meu plano. Conteúdo informativo, não é recomendação de investimento." |

## Como saber se deu certo

Sem telemetria [fato: dados no navegador].

| Medida | Hoje | Meta | Como medir |
|---|---|---|---|
| Caso do artigo | — | 16 + 15,3 + 20 + 19,5 + 3,5 = 74,3 | Teste unitário golden (H1) |
| Coerência com o Sumário | — | Razões de P, U e L iguais às do Sumário executivo; S igual a `fundedRatio` sem bens | Teste unitário |
| PDF | ≤ 14 páginas | Mesmo PDF de antes, sem nenhum conteúdo do Pulso | `check-report-print-browser.mjs` |
| Compreensão | — | O dono diz qual é o componente mais fraco e por quê em até 1 clique a partir do Panorama | Sessão observada de 10 min |
| Corte | — | Se em 30 dias (até 2027-01-22) o dono achar a aba redundante com o Sumário, a aba sai | Pergunta ao dono |

## Histórias de usuário

### H1. Cálculo do Pulso (P, U, L, O) e caso golden

Como dono do plano, quero os cinco indicadores pontuados como no artigo, para conferir minha situação com o método.

- Dados taxa de poupança 20% e meta 25%, quando calculo P, então P = 16,0.
- Dadas prestações de 9,4% da renda e limite de 40%, quando calculo U, então U = 15,3.
- Dados resgate imediato de 500.000,00 e despesas mensais de 48.000,00, quando calculo L, então a liquidez é 10,4 meses e L = 20,0.
- Dados ativos ampliados de 15.200.000,00, passivos ampliados de 12.000.000,00 e referência 1,3, quando calculo S, então a razão é 1,27 e S = 19,5.
- Dadas aplicações de 2.000.000,00, hipótese de 5% (`pulseArticleReferences`) e despesas de 48.000,00, quando calculo O, então a renda é 8.333,33 por mês, a cobertura é 17,4% e O = 3,5.
- **Golden:** dados os cinco insumos acima com `pulseArticleReferences`, quando calculo o Pulso, então o total é 74,3, a soma dos pontos exibidos é 74,3 e o componente mais fraco é Origem da renda.
- Dados os mesmos insumos com as referências padrão (4%, D3), quando calculo, então a renda é 6.666,67, a cobertura é 13,9%, O = 2,8 e o total é 73,6.
- Dado o mesmo estado, quando monto o relatório, então `pulse.savings.ratio === indicators.savingsRate.value`, e o mesmo vale para U com `debtService` e para L com `emergencyReserve`.
- Dada uma razão negativa ou acima da referência, quando pontuo, então os pontos ficam em [0, 20].
- Dadas prestações de 40% ou mais, quando calculo U, então U = 0.

### H2. Aba Pulso no Panorama

Como dono do plano, quero uma aba com o Pulso, para ver a composição e o componente mais fraco sem montar contas.

- Dado o relatório `partial`, quando abro `/panorama?aba=pulso`, então vejo a aba "Pulso" ativa, na 2ª posição entre 8 abas, com as 5 barras, os pontos com 1 casa decimal e o total.
- Dados os 5 indicadores disponíveis, quando leio o total, então ele aparece como "{total} de 100", sem rótulo de qualidade nem cor de status.
- Dado o componente de menor pontuação, quando a aba abre, então ele aparece destacado com a frase "O componente mais fraco é…". Com menos de 8 pontos, recebe a marca "componente fraco".
- Dado um empate na menor pontuação, quando a aba abre, então o destaque segue a ordem P, U, L, S, O.
- Dado L sem dados, quando a aba abre, então L mostra "Sem dados" e o motivo, e o total aparece como "N de 80 pontos possíveis", sem "de 100".
- Dados os valores ocultos, quando abro a aba, então pontos, razões e meses aparecem e todo valor em dinheiro aparece como `CHF •••••`.
- Dado o celular de 360 px, quando abro a aba, então não há rolagem horizontal da página.
- Dada a chegada do estado `complete`, quando estou na aba Pulso, então aba, rolagem e foco se mantêm.
- Dada a impressão pelo botão, a partir de qualquer aba (inclusive Pulso), quando gero o PDF, então nenhum conteúdo do Pulso aparece e o número de páginas é o mesmo de antes.

### H3. Solvência pelo balanço ampliado

Como dono do plano, quero ver se o que tenho e vou receber cobre o que vou gastar, para entender minha situação ao longo da vida.

- Dado um plano sem bens não financeiros, quando calculo S, então a razão é igual a `fundedRatio` do Balanço dos objetivos, com tolerância de 0,0001.
- Dado um imóvel de 800.000,00 incluído na solvência, quando calculo S, então B = 800.000,00 (valor no fim do ano corrente) e a razão aumenta em 800.000,00 ÷ passivos.
- Dado o mesmo imóvel marcado fora da solvência, quando calculo S, então B não o inclui.
- Dada uma dívida com parcelas no orçamento, quando calculo S, então o saldo devedor não é somado aos passivos e aparece só como informação.
- Dada uma razão de 0,95, quando abro a aba, então o alerta "Solvência abaixo de 1" aparece acima do total, mesmo que o total passe de 70.
- Dada a projeção com pendências, quando abro a aba, então S mostra o aviso "a projeção tem N pendências" com link para `/viabilidade`.
- Dada a projeção indisponível, quando abro a aba, então S mostra "Sem dados" com o motivo.
- Dada a aba, quando abro o balanço ampliado, então vejo A a G com rótulos, a taxa de desconto ("taxa real do plano, {r}% ao ano") e as limitações em nota.

### H4. Faixa do Pulso no PDF: cancelada

Cancelada em 2026-12-25 por decisão do dono: o Pulso não entra no PDF. O critério que garante isso está na H2.

### H5. Referências ajustáveis

Como dono do plano, quero ajustar as referências do Pulso à minha família, como o artigo sugere.

- Dado Meu plano, quando abro "Referências do Pulso", então vejo os 5 campos com os padrões (hipótese de O em 4%, com a nota "o artigo usa 5%") e os limites da tabela.
- Dada uma meta de poupança de 15%, quando salvo, então `plan.pulseReferences.savingsTarget = 0.15`, o histórico de patrimônio não muda (`wealth: false`) e a aba Pulso passa a mostrar "referências ajustadas".
- Dado um valor fora dos limites, quando salvo, então vejo o erro no campo e nada é gravado.
- Dado um arquivo exportado sem `pulseReferences`, quando importo, então valem os padrões.
- Dado "Restaurar referências padrão", quando aciono, então os 5 campos voltam ao padrão.

### H6. Aposentado e renda sem trabalho

Como aposentado, quero que o Pulso não me penalize por não poupar e conte os benefícios que recebo.

Regras em D1, D2 e D4. [decidido 2026-12-25]

- Dado titular sem cônjuge com aposentadoria em 2030-01 e mês de referência 2030-01, quando abro a aba, então P mostra "Não se aplica na aposentadoria", sem pontos, fora do componente mais fraco, e o total aparece como "{total} de 80".
- Dado mês de referência 2029-12 para a mesma aposentadoria em 2030-01, quando abro a aba, então P conta normalmente.
- Dados titular aposentado em 2030-01 e cônjuge ativo com aposentadoria em 2033-01, com mês de referência 2031-06, quando abro a aba, então P conta normalmente.
- Dado cônjuge ativo sem mês de aposentadoria, quando o titular já se aposentou, então P conta normalmente.
- Dados aposentadoria de 6.000,00 e aluguel de 2.000,00 planejados no mês, aplicações de 1.200.000,00, hipótese de 4% e despesas de 20.000,00, quando calculo O, então a renda sem trabalho é 4.000,00 + 6.000,00 + 2.000,00 = 12.000,00, a cobertura é 60% e O = 12,0. O detalhe mostra as três parcelas.
- Dadas as mesmas rendas com despesas de 10.000,00, quando calculo O, então a cobertura fica limitada a 100% e O = 20,0.
- Dados um salário, um "Rendimentos" e um "Reembolsos" planejados no mês, quando calculo O, então nenhum deles entra no numerador.
- Dada carteira vazia e aposentadoria de 6.000,00 no mês, com despesas de 10.000,00, quando calculo O, então O está disponível, com cobertura de 60% e O = 12,0.
- Dados benefício em pagamento e um investimento de classe `pension` com saldo, quando abro a aba, então O soma os dois e mostra a nota de possível dupla contagem com link para `/carteira`.

## Prioridade (RICE)

Alcance = visitas ao Panorama por mês do dono (10) [suposição]. Impacto de 1 a 3. Esforço em horas [suposição; estimativa do dev pendente].

| Item | Alcance | Impacto | Confiança | Esforço (h) | RICE | Ordem |
|---|---|---|---|---|---|---|
| H1 Cálculo + golden | 10 | 3 | 80% | 3 | 8,0 | 1 |
| H2 Aba Pulso | 10 | 3 | 80% | 4 | 6,0 | 2 |
| H3 Solvência ampliada | 10 | 2 | 50% | 3 | 3,3 | 3 |
| H6 Aposentado e benefícios | 10 | 1 | 50% | 1,5 | 3,3 | 4 |
| H4 Faixa no PDF | — | — | — | — | — | Cancelada (dono, 2026-12-25) |
| H5 Referências ajustáveis | 2 | 1 | 50% | 3 | 0,3 | 5 |

H1 e H2 vêm primeiro: sem eles não há tela. H3 empata com H6 no RICE, mas vem antes porque sem ele o total fica sempre "de 80". Para o dono, que ainda não se aposentou, H6 hoje só muda O se houver aluguel. Ainda assim, H6 e D3 são entregues agora para fechar as regras. Se faltar tempo, corta-se H5; sem ela valem os padrões, com o aviso.

## Fora de escopo

- Histórico mensal do Pulso (como `goalsHistory`). Vai para o backlog.
- Referências por etapa de vida: o artigo promete tratar disso "nos próximos artigos". Aguardar.
- O Pulso na Visão geral (`/`).
- Sensibilidade da Solvência à taxa de desconto e Monte Carlo do Pulso.
- Seguros e proteção do capital humano, que o artigo cita como prioridade. O app não tem esses dados [fato: capítulo 13].
- Edição dentro do Panorama, comparação entre famílias e faixas qualitativas do total.
- Qualquer mudança nos limites do Sumário executivo.

## Riscos

| Risco | Sinal | Mitigação |
|---|---|---|
| Duas referências para a mesma razão (20% × 25%, 36–43% × 40%) confundem | O dono pergunta "qual vale?" | O cartão nomeia "referência do Pulso". [validar] unificar |
| P instável em janeiro (base de 1 mês) | P oscila muito no início do ano | O detalhe mostra "base: N meses realizados". [validar] passar para os últimos 12 meses |
| O balanço ampliado depende de muitas premissas | S muda muito ao trocar a taxa do plano | Taxa e limitações escritas na tela |
| Imóvel com aluguel conta duas vezes | S alto com imóvel alugado | Chave de imóveis na solvência; pergunta ao dono |
| "Pulso" colide com o "pulso rápido" da Visão geral em `panorama-financeiro.md` | Confusão de nome | Nome completo "Índice Pulso" na aba e nos textos |
| Hipótese padrão (4%) diferente da do artigo (5%) | O dono compara com o artigo e vê outro número | Ajuda de O cita os 5%; golden com `pulseArticleReferences`; dono pode voltar a 5% em Meu plano |
| Benefício em pagamento e saldo de previdência contados duas vezes em O | O alto para aposentado | Nota `pension-double-count` (D4) |

Ao entregar: atualizar a tabela de abas de `docs/product/panorama-financeiro.md` (8 abas, Pulso em 2º).

## Perguntas abertas

Respondidas em 2026-12-25:

- Aposentado: P sai do total, "de 80" (D1). [decidido 2026-12-25]
- Origem da renda: soma benefícios e aluguéis em pagamento (D2). [decidido 2026-12-25]
- Hipótese de renda: 4% real líquido, com o valor de 5% do artigo como referência citada (D3). [decidido 2026-12-25]
- Previdência restrita na base de O: entra, com nota de dupla contagem (D4). [decidido 2026-12-25]
- PDF: o Pulso não entra (decisão do dono).

Ainda em aberto [validar]:

1. Solvência: o imóvel próprio entra no ativo? Vale a chave "imóveis na solvência"?
2. Manter as referências do Pulso diferentes das do Sumário executivo, ou unificar?
