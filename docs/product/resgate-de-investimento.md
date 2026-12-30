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
