# Limite de despesas: 65% da renda

Spec de 2026-12-26. Desenho aprovado pelo dono em 2026-12-26. Plano: [limite-despesas-plano.md](limite-despesas-plano.md).

Rótulos: [fato] verificado no código; [dono] aprovado pelo dono; [decisão] escolha nossa, o dono pode reverter.

## Objetivo

Mostrar quanto do limite de 65% da renda as despesas usam e avisar o que está passando dele.

## Abordagens

| Abordagem | Avaliação |
|---|---|
| **Panorama > Fluxo e gastos, com aviso em Orçamento > Conferir o mês** (escolhida) [dono] | Usa a mesma conta da Taxa de poupança. O aviso leva quem está no Orçamento até a análise |
| Só em Conferir o mês | É onde se age, mas o filtro por país separa renda e gastos, e a análise do ano saiu dali em 2026-11 |
| Visão geral | Usa só o planejado e pode somar a previdência. Daria um percentual diferente do Panorama |

## Regras

- **Uso** = consumo ÷ receitas. Consumo = necessidades + desejos + dívidas (com consórcio) + outras. Previdência fica fora [dono]. Uso + taxa de poupança = 100%.
- **Renda**: todas as receitas do orçamento, inclusive reembolsos e rendimentos [dono].
- **Período**: de janeiro ao mês de referência. Usa os meses realizados com receita e despesa. Sem nenhum, usa o planejado [dono]. É a base que a Taxa de poupança já usa [fato].
- **Limite**: 65% fixo na primeira versão [dono]. Vale também na aposentadoria [decisão].
- **Comparação em centavos**, nunca pelo percentual arredondado.

| Estado | Regra | Aparência |
|---|---|---|
| `within` | uso < 60% | verde, "Dentro do limite" |
| `near` | 60% ≤ uso ≤ 65% | neutra, "Perto do limite" |
| `above` | uso > 65% | âmbar, "Acima do limite" |
| `over-income` | uso > 100% | vermelha, "Acima da renda" |
| `unavailable` | receitas = 0 | sem barra, com orientação |

## O que está ultrapassando

O limite é sobre o total: nenhuma categoria tem limite próprio. O excesso (consumo − 65% da renda) se divide em três partes que fecham em centavos:

1. **O plano já passava do limite**: consumo planejado − 65% da renda planejada.
2. **Gastos diferentes do planejado**: consumo realizado − consumo planejado.
3. **Renda diferente da planejada**: o restante, igual a −65% × (renda realizada − planejada).

Parte negativa reduz o excesso, e o rótulo diz isso. As partes comparam os mesmos meses do uso.

Abaixo, as categorias acima do planejado (as sem planejado também), da maior para a menor. Uma linha com as que ficaram abaixo fecha a soma com a parte 2. "Voltar X ao planejado bastaria" só aparece se o desvio de X cobrir o excesso.

Sem realizado, ou sem despesa e receita planejadas nesses meses, não há divisão: a tela mostra os cinco maiores gastos, com a frase "Peso não é excesso: o limite vale para o total."

## Avisos sobre a base

- O mês atual entra na conta: "Inclui dezembro de 2026, em andamento. O resultado ainda pode mudar."
- Um ou dois meses realizados: "Só N meses realizados: uma conta anual pode distorcer o resultado."
- Há parcelas de consórcio ou dívida: já contam como despesa, mesmo quando parte vira patrimônio.

## Telas

**Panorama > Fluxo e gastos**, primeiro bloco: título, estado, barra de 0 a 100% da renda com marca em 65%, usado, limite, excesso ou folga, base, partes, categorias e link para Categorias do orçamento. Acima de 100%, a barra fica cheia e o texto traz o valor real. Com valores ocultos, só o dinheiro é mascarado.

**Orçamento > Conferir o mês**: uma linha, só em `above` e `over-income`, com link para o bloco. Some com valores ocultos ou com filtro de país. Usa sempre o plano completo.

**PDF**: o bloco não entra [dono].

## Convivência com outras referências

65% de despesas equivale a poupar 35%. O Sumário aceita 20%, e o Pulso usa 25%. Por isso a tela diz "seu limite" e traz a nota fixa: "Este limite é mais rígido que a poupança de 20% do Sumário e a meta padrão de 25% do Pulso." Nenhum limite atual muda, e não há 12º indicador.

## Acessibilidade

- Estado em texto e ícone, nunca só em cor. O trecho acima do limite tem hachura.
- Barra com `aria-hidden`; os mesmos dados estão em texto.
- Sem `role="alert"`, porque o estado já existe ao abrir a página.
- Sem rolagem lateral em 320 px. Texto com contraste de 4,5:1, barra e marca com 3:1.

## Fora desta versão

Limite ajustável, separar a parte do consórcio que vira patrimônio, mudar a conta de previdência da Visão geral e tirar o mês em andamento da base.
