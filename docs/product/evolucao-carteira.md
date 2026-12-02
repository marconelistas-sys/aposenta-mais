# Evolução da carteira e rendimento esperado

Decisões de dezembro de 2026, tomadas com o dono, sob a ótica de UX e de planejamento financeiro. Código em `src/domain/portfolio-balance-history.js`, `src/domain/portfolio-return.js` (`rateOrigin`) e `src/features/investments/investments.js`.

## Evolução da carteira

O painel fica no topo da Carteira, antes do rendimento esperado. Mostra a carteira inteira, com todos os investimentos e contas, na moeda do plano:

- **Saldo**: a soma, em cada data com algum saldo informado, do último saldo de cada investimento.
- **Aportado**: o primeiro saldo de cada investimento mais as aplicações e menos os resgates. A distância entre as duas linhas é o rendimento acumulado.
- **Rendimento realizado**: o mesmo cálculo de cada investimento (Dietz modificado, encadeado, janela de 90 a 730 dias, faixa plausível), aplicado à soma. É nominal na moeda do plano. A versão real desconta a inflação do plano, que é uma premissa, não a inflação realizada.

Regras:

- Um investimento entra no seu primeiro saldo, e um saldo basta. A entrada sobe saldo e aportado juntos. No cálculo do realizado, a entrada acontece no fim do período, então não infla a base.
- O último ponto de cada investimento é o saldo atual, e o gráfico termina no total da Carteira. Uma diferença que nenhum saldo mediu conta como aporte ou resgate, nunca como rendimento. É o caso do saldo derivado de aplicações e resgates. Investimentos sem data entram na data mais recente.
- Saldos antigos seguem valendo até o próximo. Numa previdência atualizada uma vez por ano, o ganho do ano aparece inteiro na data do certificado.
- Moeda estrangeira é convertida pelo câmbio de hoje em todas as datas. A variação cambial fica fora do rendimento, e o painel avisa.
- Contas bancárias atualizadas por extrato (classe Caixa com conta vinculada) não rendem: toda variação é entrada ou saída. Poupança e caixa informados à mão têm os juros medidos normalmente.
- Com valores ocultos, o gráfico some e o realizado, que é só uma taxa, continua visível.

O gráfico e a tabela "Ver dados" são os mesmos do cartão de cada investimento (`renderBalanceHistory`), abertos por padrão. O Panorama, capítulo da carteira, usa o mesmo histórico agregado.

## Panorama, capítulo 6 (Sua carteira de verdade)

O capítulo usa o mesmo histórico:

- **Motivo em cada investimento.** A coluna Janela mostrava "Sem histórico" sempre que não havia realizado. Agora diz o motivo: "1 saldo, de DD/MM/AAAA: falta outro", "N saldos, D dias: mínimo 90", "Variação não parece rendimento", "Conta por extrato: entradas e saídas, sem rendimento" ou "Sem saldo com data".
- **Carteira inteira.** O realizado agregado (soma dos saldos, como em Evolução da carteira) aparece como indicador "Carteira inteira, realizado". Ele é descontado pela inflação oficial de 12 meses da moeda do plano, ou pela do plano quando não há dado oficial.
- **Resposta sem investimento medido.** Quando nenhum investimento sozinho tem saldos suficientes, mas a soma tem, a resposta e a manchete usam o realizado da carteira inteira.

## Rendimento esperado da carteira

Este é o antigo "Rendimento da carteira (fontes oficiais)". O título mudou porque as taxas não vêm só de fontes oficiais. Continua sendo a média do retorno real de cada investimento, ponderada pelo saldo, para o ano seguinte e o longo prazo. A tabela "Taxa de cada investimento e de onde ela vem" mostra a origem de cada taxa, na ordem em que os motores a aplicam:

1. Informado para o ano.
2. Medido pelos saldos, com o período. Exige pelo menos 2 saldos, 90 dias de intervalo e variação plausível.
3. Padrão do plano.
4. Taxa informada sobre índice oficial (CDI ou inflação do Banco Central do Brasil e do Banco Nacional Suíço).
5. Taxa informada.

Abaixo da tabela ficam a parcela da carteira, por saldo, que usa rendimento medido (oculta com valores ocultos) e o realizado da carteira para comparar.

Ressalva de planejamento: o rendimento medido nos últimos dois anos vale como premissa para todo o futuro. Depois de um período bom, isso é otimista. Por isso a tabela mostra o medido ao lado do longo prazo. A pessoa pode escolher o rendimento informado em cada investimento.

## Previdência com histórico

A planilha da Funpresp traz, em cada contribuição, o valor investido e as cotas compradas. O preço pago na data é reserva ÷ cotas, e o saldo em cada data é o total de cotas acumuladas × esse preço. A importação grava esses saldos, com as contribuições reais como fluxo, e o rendimento da Funpresp passa a ser medido na hora. Ver `importacao-saldo-previdencia.md`.
