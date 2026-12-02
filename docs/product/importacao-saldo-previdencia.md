# Importação de saldo de previdência

Na Carteira, a seção “Importar saldo de previdência” atualiza um investimento existente da classe Previdência. Não cria movimentos no orçamento nem muda os aportes, a rentabilidade ou as regras de liberação.

## Fluxo

1. Selecione um PDF ou TXT de até 1 MB com texto selecionável, ou a planilha de contribuições da Funpresp (.xlsx).
2. Confira fundo, conta de origem, moeda, data e saldo atual.
3. Selecione o investimento de destino e revise os valores anterior e novo.
4. Confirme a atualização do patrimônio.

O leitor reconhece o certificado BVK “Vorsorgedaten per”, usa a data do certificado e somente “Sparguthaben aktuell”. Projeções de aposentadoria, parcelas BVG, benefícios e limites de compra ou antecipação ficam fora do saldo. O arquivo completo e os dados pessoais do certificado não são armazenados.

Uma conta de origem já vinculada não pode ser substituída por outra. A moeda deve coincidir com a moeda nativa do investimento. Documentos com data igual ou anterior ao saldo cadastrado são bloqueados. Saldos sem data exigem a mesma revisão e confirmação explícitas. Uma sugestão de destino não confirma a importação.

## Funpresp

A Funpresp entrega o histórico de contribuições em planilha, sem saldo. Cada linha mostra como a contribuição foi distribuída (taxa de carregamento, FCBE, CAR, reserva normal RAN e suplementar RAS), as cotas compradas e a rentabilidade até a emissão. O saldo atual é a soma de RAN, RAS e rentabilidade de todas as linhas. Taxa de carregamento, FCBE e CAR não são reserva individual e ficam fora. Estornos entram com valor negativo.

A planilha é reconhecida pelo conteúdo, mesmo salva com outra extensão, e pelas 13 colunas do cabeçalho. Exportações abertas com a codificação errada (“MÃªs”) e com cada valor partido em duas células na vírgula decimal (“R$ 1.802” e 83) são lidas corretamente. Antes de aceitar, cada linha é conferida: o valor da contribuição precisa ser igual à soma de taxa, FCBE, CAR, RAN e RAS, exceto contribuições ainda não distribuídas, com todas as partes zeradas. Reserva mais rentabilidade dividida pelas cotas precisa dar o mesmo valor de cota em todas as linhas, com tolerância de 1%. Qualquer divergência bloqueia a importação e indica a linha.

A planilha não informa a data do saldo. O campo vem preenchido com a data em que o arquivo foi gerado, registrada dentro do .xlsx, e deve ser conferido. A conta de origem é `funpresp:` seguido do patrocinador (por exemplo, `funpresp:SJMG`). A mensagem da leitura mostra o número de contribuições, o período, as cotas e o valor da cota. A leitura do .xlsx é local, sem biblioteca externa, e considera somente a primeira aba.

A importação também grava o histórico do saldo. Em cada data de recolhimento, o saldo é o total de cotas acumuladas × o preço pago naquele dia (reserva ÷ cotas). O fluxo é a reserva comprada desde o ponto anterior, ou seja, o dinheiro que entrou de fato, já sem taxa de carregamento, FCBE e CAR. O saldo atual fecha o histórico sem fluxo. Os pontos antigos da conta, anteriores à planilha, são mantidos. Com isso, o rendimento da Funpresp passa a ser medido imediatamente, sem aportes estimados. Uma planilha já importada pode ser importada de novo na mesma data só para completar o histórico. Data anterior continua bloqueada.

## Importação pelo Orçamento

O fluxo geral de extratos também reconhece certificados BVK em PDF ou TXT. O certificado gera somente uma proposta de atualização de saldo, sem lançamentos no orçamento. A revisão identifica a previdência em CHF pelo nome BVK ou pelo vínculo anterior com a conta. Destinos ambíguos, contas diferentes e documentos antigos não atualizam o patrimônio. Um saldo sem data exige seleção explícita na revisão.

## Outros fundos

Os campos podem ser preenchidos manualmente conforme o documento de outro fundo. Use uma identificação de conta estável e distinta para cada contrato. O mesmo processo de revisão, validação, conversão e persistência atende todos os fundos.

Para adicionar leitura automática, inclua um adaptador em `src/domain/pension-balance-import.js`, com identificação do formato e extração de `name`, `sourceAccount`, `currency`, `asOfDate` e `amount`. O adaptador deve rejeitar documentos ambíguos e usar apenas capital atual. Não infira saldo a partir de benefícios ou projeções. A leitura local de PDFs é compartilhada com os extratos bancários.

## Verificação

Execute `npm run validate` e `npm run test:pension-import-browser`. O teste de navegador usa um plano e banco temporários e cobre o certificado BVK e a planilha Funpresp. Para verificar um certificado real localmente, passe o caminho ao script `scripts/check-pension-import-browser.mjs`. O arquivo real não integra as fixtures do projeto.
