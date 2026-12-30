# Resgate de investimento na Carteira

Implementado em 2026-12-30, a pedido do dono.

## Problema

Excluir um investimento apagava o saldo do patrimônio, sem passar para nenhuma conta, e apagava também o passado dele no gráfico da carteira.

## Decisão

Dois botões com significados diferentes no cartão do investimento:

- **Resgatar:** parcial ou total. O dinheiro vai para o destino escolhido.
- **Excluir:** só para cadastro por engano. O aviso diz que o saldo some e indica Resgatar.

## Regras

| Assunto | Regra |
|---|---|
| Valor | Bruto, na moeda do investimento. "Resgatar tudo" preenche com o saldo do dia |
| Saldo no dia | Começa com o saldo cadastrado e pode ser atualizado se rendeu. O resgate não pode ser maior |
| Destino | Conta ou investimento da Carteira, nova conta com liquidez imediata, ou fora da Carteira |
| Imposto e taxas | Diferença entre o resgatado e o recebido. Reduz o patrimônio, sem contar como despesa nem como rendimento negativo |
| Dupla contagem | Se o saldo do destino é da data do resgate ou posterior, a pessoa diz se ele já inclui o dinheiro |
| Data | De hoje para trás, até a data do último saldo do investimento |
| Parcial | O investimento continua na Carteira, com o mesmo aporte mensal |
| Total | O investimento vai para "Encerrados" (`plan.closedInvestments`), fora dos totais e do limite de 30. O aporte para ou passa para o destino |
| Orçamento | Não cria receita nem despesa |
| Extrato posterior | O saldo depois do resgate vira a base. Movimentos importados até essa data não contam de novo |
| Previdência | O app não calcula imposto. O resgate total exige desvincular as contribuições antes |
| Desfazer | Por 15 segundos, no aviso, se nada mais mudou no plano |

A saída e a entrada ficam em `balanceHistory`, no campo `transfer`, incluídas em `flow`.

## Alternativas descartadas

- Mandar o saldo para a conta ao excluir: cria dinheiro falso quando o cadastro foi um erro.
- Só melhorar o aviso: a pessoa teria de ajustar a conta à mão.

## Saldos e resgates lidos do extrato

Pedido do dono em 2026-12-30: conferir se o saldo e os resgates seguem o extrato mais atual.

| Assunto | Regra |
|---|---|
| Fonte do saldo | Seção "Aplicações Financeiras" do PDF do Banco do Brasil, na data final do período. O Excel não traz esse saldo |
| Qual extrato vale | O de data mais nova, em qualquer ordem de importação |
| Mesma data | O extrato substitui o saldo calculado por movimentos. Se o saldo foi digitado, veio de outro extrato ou de Resgatar, a pessoa confirma |
| Movimento detectado | Vem marcado quando corresponde a um só investimento com saldo datado. Pode ser desmarcado |
| Já registrado em Resgatar | Vem desmarcado, com aviso, se está a até 5 dias e entre 70% e 100% do valor |
| Queda sem resgate | Aviso na revisão quando mais de 5% do saldo cai sem explicação, porque contaria como prejuízo |
| Resgate importado depois | Corrige o fluxo dos períodos já gravados no histórico |
| Aplicação que some da lista | A revisão pergunta se foi encerrada. Nada é zerado sem confirmação. Só vale para aplicações já atualizadas por extrato da mesma conta |
| Textos reconhecidos | Resgate ou aplicação ao lado do nome de um produto (CDB, RDB, LCI, LCA, fundo, Tesouro, BB MM, BB RF), e vencimento de CDB, RDB, LCI, LCA ou Tesouro. Juros, IOF, imposto e tarifas ficam no orçamento |

Os limites de 5 dias, 70% e 5% são escolhas do desenvolvimento, sem medição em extratos reais.
