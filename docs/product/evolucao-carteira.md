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

### Período do gráfico (2026-12-03)

O dono achou o gráfico deformado: uma previdência com saldos mensais de até três anos e as contas com saldos só do fim de 2026 deixavam a linha baixa por anos e os pontos recentes amontoados à direita. Análise do agente de UI, implementada assim:

- **Período:** botões "6 meses", "1 ano", "2 anos" e "Tudo" (183, 365 e 730 dias antes da última data), logo abaixo do título "Gráfico e dados da carteira". Padrão: 1 ano. Só aparecem os períodos que cortam algo e mantêm duas datas; sem nenhum, não há controle. A escolha fica na memória da tela (`portfolioEvolutionView`), não no plano salvo, e volta a 1 ano ao recarregar. Só no painel da carteira, não nos cartões de investimento.
- **Aportado no período:** o primeiro saldo do período vira o ponto de partida, sem fluxo. A distância entre as linhas passa a ser o rendimento no período, e o texto diz "rendimento no período" e "No período, o aportado parte do saldo de DD/MM/AAAA…". Em "Tudo", continua "rendimento acumulado".
- **Queda desde o pico e "Ver dados"** seguem o período. **O rendimento realizado não muda:** mantém a própria janela de 90 a 730 dias, porque alimenta o rendimento esperado e o Panorama.
- **Correções no mesmo pacote:** o agregado não corta mais em 36 datas, nem no gráfico nem no realizado; a queda desde o pico desconta a entrada de investimentos, como o realizado; o rótulo do meio do eixo X é a data mais perto do meio do tempo e some se encostar nos outros; os pontos ficam menores quando as datas se amontoam; o resumo diz "N datas".
- **Continua:** a subida no dia em que um investimento entra na carteira. Se o gráfico ainda parecer deformado, o próximo passo é marcar essas entradas no eixo X e no leitor de pontos.
- **[validar]** Em 2026-11-12 o dono decidiu deixar de fora a queda desde o pico da carteira inteira (`avaliacao-ux-grafico-saldo.md`), mas o painel a mostra, por usar o componente dos cartões. Confirmar se fica.
- **Fora daqui:** o gráfico do capítulo da carteira no Panorama usa a série completa e tem a mesma compressão.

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
