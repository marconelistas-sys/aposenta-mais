# Planejador Financeiro

MVP web para planejamento de aposentadoria. Ele transforma patrimônio, aporte, prazo e premissas financeiras em uma projeção clara de renda mensal.

## Início local

Use Node.js 24 ou superior e `npm run dev`. Abra http://127.0.0.1:4173. Entre inicialmente pelo Supabase. No Perfil, ative banco e login locais, defina uma senha local e guarde o código de recuperação. Depois escolha Supabase ou SQLite como destino da sincronização manual.

- [Banco local, backup e extratos](docs/product/banco-local-e-extratos.md)
- [Migrar Supabase para SQLite](docs/product/migracao-supabase-sqlite.md)
- [Duas sprints de usabilidade](docs/product/sprints-usabilidade-extratos-local.md)
- [Ciclo de três sprints: revisão, cenários e cópias](docs/product/proximas-tres-sprints.md)
- [Titularidade, histórico de extratos e recorrências](docs/product/sprints-titularidade-historico-recorrencias.md)
- [Imóveis, solvência e usabilidade dos gráficos](docs/product/sprints-imoveis-solvencia-usabilidade.md)
- [Dashboard com instrumentos visuais](docs/product/dashboard-instrumentos-visuais.md)
- [Valores monetários e transferências guiadas](docs/product/sprint-valores-transferencias.md)
- [Três sprints: valores sem quebra e navegação com ícones](docs/product/sprints-leitura-navegacao.md)
- [Orçamento em tela dedicada](docs/product/orcamento-tela-dedicada.md)
- [Cônjuge e conferência de pagamentos, três sprints](docs/product/sprints-conjuge-pagamentos.md)
- [Legibilidade e pressão dos gastos, três sprints](docs/product/sprints-pressao-orcamento.md)
- [Comparação visual de receitas e despesas](docs/product/sprint-comparacao-receitas-despesas.md)
- [Composição do patrimônio ao passar o mouse](docs/product/composicao-patrimonio-callout.md)
- [Acompanhamento mensal do previsto e registrado](docs/product/sprint-acompanhamento-mensal.md)
- [Pagamentos parciais no Calendário](docs/product/sprint-pagamentos-parciais.md)
- [Divisão de pagamentos entre vencimentos](docs/product/sprint-rateio-pagamentos.md)
- [Sprint 34: carteira confiável](docs/product/sprint-34-carteira-confiavel.md)
- [Regras do diagnóstico da carteira](docs/finance/diagnostico-carteira.md)
- [Sprint 35: leitura mensal e alocação-alvo](docs/product/sprint-35-leitura-mensal-alocacao.md)
- [Sprint 36: fluxo em abas, risco por classe e exposição geográfica](docs/product/sprint-36-abas-risco-exposicao.md)
- [Sprint 37: correlação por par, câmbio na projeção e abas](docs/product/sprint-37-correlacao-cambio-abas.md)
- [Sprint 38: consórcio compreensível](docs/product/sprint-38-consorcio-compreensivel.md)
- [Sprint 39: precatório e patrimônio visual](docs/product/sprint-39-precatorio-patrimonio.md)
- [Sprint 40: abas unificadas, categorias do calendário e correlação](docs/product/sprint-40-abas-categorias-correlacao.md)
- [Sprint 41: affordance e consistência visual](docs/product/sprint-41-affordance-consistencia.md)

## O que está pronto

- Retorno real por ano em cada investimento, com prioridade sobre a taxa habitual e aplicação na acumulação, projeção anual e risco.
- Patrimônio total líquido de dívidas junto ao gráfico de fluxo, com escala própria, para distinguir consumo de patrimônio e falta de liquidez.
- Destaque da sustentabilidade familiar até a data-alvo, com estados sustentável, insuficiente e avaliação incompleta.

- Prazo mensal confirmado compartilhado por orçamento e projeção, incluindo o período final parcial.
- Cenário opcional de retiradas de investimentos disponíveis, com déficits não financiados explícitos.
- Edição de contas e movimentos e conferência manual de saldo contra extrato, sem ajustes automáticos.

- Cadastro guiado com moeda, frequência mensal, anual ou única e períodos opcionais.
- Contas manuais e transferências, com saldos separados do orçamento e do patrimônio.
- Comparação de aportes limitados à capacidade mensal, verificações de consistência e liquidez declarada por investimento.

- Entrada sem valores, fechamento do plano local após logout e reabertura explícita, sem apagar o armazenamento automaticamente.
- Construção guiada em quatro etapas até a visão completa do orçamento e aposentadoria, com patrimônio inicial explícito.

- Cobertura da reserva em meses, sensibilidade das despesas e comparação de momentos da aposentadoria, adaptadas da análise do finapp.

- Mês de aposentadoria confirmado no orçamento e término de receitas vinculado a ele, com datas manuais preservadas.

- Guia inicial e evolução mensal de receitas, despesas e saldo previsto, com atalho para término salarial antes da aposentadoria estimada.

- Controle de conflitos por revisão na gravação remota e recuperação de três versões locais.
- Registro de até 50 operações de dados, consultável e exportável pelo Perfil.

- Painel responsivo com renda estimada, meta, patrimônio e fontes de renda.
- Plano com ajuste de aporte mensal.
- Carteira com saldo, aporte e retorno real por investimento.
- Retorno do plano usado como padrão dinâmico, com taxa específica opcional por investimento.
- Taxas reais, nominais, percentual do CDI e IPCA mais taxa convertidas para retorno real.
- Inflação esperada configurável para manter projeções em poder de compra atual.
- Comparação do impacto dos rendimentos e sensibilidade de menos 1 ponto percentual.
- Simulador com cálculo instantâneo no navegador.
- Fluxo de caixa por lançamento, com moeda, categoria, frequência e reserva de emergência.
- Cálculo de saldo, taxa de poupança, comprometimento e aporte sustentável.
- Comparação entre aporte atual, sustentável e necessário para a meta.
- Receitas e despesas em BRL, EUR, USD ou CHF, consolidadas na moeda da visão geral.
- Cotação pública do Banco Central Europeu com fonte, data e estado de atualização.
- Histórico cambial de 90 dias e simulação de variação entre -50% e 50% no orçamento, sem alterar o plano.
- Simulação cambial do patrimônio com parcela exposta informada por investimento e comparação dos saldos.
- Categorias comuns de internet banking e criação simplificada de novas categorias.
- Datas de início e fim para receitas, despesas e contribuições recorrentes.
- Importação local de até 100 lançamentos por arquivo TXT, com prévia, mapeamento e controle de duplicidades.
- Comparação mensal entre orçamento planejado e valores realizados.
- Edição de lançamentos sem exclusão, com preservação da origem importada.
- Contribuições de previdência complementar no orçamento e no patrimônio projetado.
- Área de conteúdos e preferências.
- Opção para ocultar valores e exportar os dados locais.
- Exclusão irreversível do plano, cenários e preferências armazenados localmente.
- Aviso de privacidade acessível pela aplicação.
- Política de Segurança de Conteúdo e cabeçalhos defensivos no servidor local.
- Cadastro, login, recuperação de senha e logout integrados ao Supabase Auth.
- Sessão em cookies `HttpOnly`, sem tokens no `localStorage`.
- Sincronização financeira manual e opcional após consentimento explícito.
- PostgreSQL com uma linha por usuário e políticas RLS para todas as operações.
- Restauração e exclusão independentes da cópia remota.
- Estado de privacidade visível para uso local, conta e cópia remota.
- Motor financeiro isolado da interface.
- Gráfico patrimonial calculado pelo mesmo motor da projeção.
- Estado local validado e versionado.
- Comparação de até três cenários salvos no dispositivo com gráfico por retorno real.
- Restauração do plano, orçamento e moeda a partir de um cenário salvo.
- Testes automatizados com o executor nativo do Node.js.
- Build estático sem dependências de pacotes npm.

## Como executar

Você precisa do Node.js 24 ou superior.

```bash
./run-app.sh
```

Abra `http://127.0.0.1:4173`.

### Usar no celular, na mesma rede Wi-Fi

```bash
./run-app.sh --rede
```

O script mostra o endereço do Mac na rede, por exemplo `http://192.168.1.21:4173`. Abra esse endereço no navegador do celular, conectado à mesma Wi-Fi. No iPhone, use Safari, Compartilhar e Adicionar à Tela de Início. No Android, use Chrome, menu e Adicionar à tela inicial. O app abre em tela cheia com o ícone do Planejador Financeiro.

- O Mac precisa estar ligado, na mesma rede e com o script rodando. Na primeira vez, o macOS pode pedir para permitir conexões de entrada do `node`.
- A conexão é HTTP, sem criptografia. Use só em uma Wi-Fi de confiança, nunca em rede pública, e encerre com Ctrl+C ao terminar.
- No Mac, continue usando `http://127.0.0.1:4173`. Os dois endereços aceitam login e gravação. Outras origens continuam bloqueadas.
- Se o IP do Mac mudar, reinicie o script e abra o novo endereço. O atalho salvo na tela inicial usa o endereço antigo e precisa ser recriado.

Para atualizar retornos, abra Carteira, escolha Editar e avance até Rendimento. Em “Ajustar retorno real por ano”, informe uma linha por ano, por exemplo `2027: 4,5%`. O ajuste vale apenas naquele ano. Anos sem ajuste usam a taxa habitual do investimento. Remover a linha restaura essa regra. Os ajustes não alteram o saldo atual. [Regras de cálculo e validação](docs/product/retornos-anuais-sustentabilidade.md).

O script valida o Node.js e o npm antes de iniciar o servidor. Configure a URL e a chave pública Supabase no `.env` para o primeiro acesso. Como alternativa, execute `npm run dev` diretamente.

Para configurar o acesso inicial, copie `.env.example` para `.env` e preencha a URL e a chave publicável do projeto. O comando de desenvolvimento carrega o arquivo automaticamente.

```bash
npm run dev
```

Sem essas variáveis, a aplicação continua em modo de demonstração e informa que as contas ainda não foram configuradas. Consulte `docs/security/supabase-auth.md` para configurar URLs e modelos de e-mail.

Na visão geral, escolha BRL, EUR, USD ou CHF. A troca converte os valores do plano pela cotação exibida. Cada lançamento do orçamento mantém sua moeda original. Planos salvos antes dessa opção são migrados para BRL.

O servidor consulta a taxa diária oficial do Banco Central Europeu e mantém cache por seis horas. Quando a consulta falha, o dashboard identifica a última referência embutida como desatualizada. Nenhum dado financeiro é enviado ao BCE.

Para ativar a cópia remota, aplique a migração da Sprint 6 no projeto Supabase:

```bash
supabase db push
```

Você também pode executar o arquivo `supabase/migrations/202609040001_sprint_6_financial_plans.sql` no SQL Editor do Supabase. A aplicação usa apenas a chave publicável e o token da sessão do usuário. Não configure uma chave `service_role` neste fluxo.

Para validar a URL e a chave publicável sem criar usuários:

```bash
npm run check:auth-config
```

Para validar RLS, restauração e exclusão no projeto hospedado, configure duas contas confirmadas nas variáveis `TEST_USER_A_*` e `TEST_USER_B_*` e execute:

```bash
npm run test:rls
```

Para validar todo o projeto:

```bash
npm run validate
```

Para gerar os arquivos de produção:

```bash
npm run build
```

O resultado fica em `dist/`.

## Estrutura

```text
aposenta-plus/
├── public/
│   └── favicon.svg
├── scripts/
│   ├── build.mjs
│   ├── dev-server.mjs
│   └── security-headers.mjs
├── src/
│   ├── app/
│   │   ├── layout.js
│   │   └── state.js
│   ├── data/
│   │   ├── mock-cash-flow.js
│   │   └── mock-plan.js
│   ├── domain/
│   │   ├── cash-flow.js
│   │   └── retirement.js
│   ├── features/
│   │   ├── content/
│   │   ├── cash-flow/
│   │   ├── dashboard/
│   │   ├── investments/
│   │   ├── plan/
│   │   ├── profile/
│   │   ├── privacy/
│   │   └── simulations/
│   ├── server/
│   │   ├── auth/
│   │   └── data/
│   ├── shared/
│   │   ├── formatters.js
│   │   └── icons.js
│   ├── styles/
│   │   ├── app.css
│   │   ├── responsive.css
│   │   └── tokens.css
│   └── main.js
├── tests/
│   └── retirement.test.js
├── supabase/
│   └── migrations/
├── index.html
└── package.json
```

## Decisões técnicas

- A primeira versão não usa dependências. Isso reduz instalação, risco de pacote e tempo para iniciar.
- A regra de projeção fica em `src/domain`. A interface não contém fórmulas financeiras.
- O plano e o fluxo de caixa continuam em `localStorage` por padrão. O Supabase recebe uma cópia financeira somente após ação e consentimento explícitos.
- A sincronização é manual. O login consulta o estado da cópia, mas não envia o documento financeiro.
- A cópia remota não inclui preferências visuais, credenciais ou tokens.
- Receitas eventuais não financiam automaticamente compromissos recorrentes.
- A reserva de emergência fica separada do patrimônio de aposentadoria.
- O aporte atual não é descontado como despesa para evitar dupla contagem.
- Tokens de acesso e renovação ficam em cookies `HttpOnly` controlados pelo backend Node.
- Valores futuros usam retorno real. Isso mantém a leitura em poder de compra de hoje.
- A projeção usa capitalização mensal equivalente à taxa real efetiva anual de cada cenário.
- Contribuições previdenciárias reduzem o saldo disponível do orçamento e entram como aportes programados no motor patrimonial.
- O importador TXT processa o arquivo no navegador, exige confirmação e não envia o extrato ao servidor.
- As taxas cambiais servem para planejamento. Elas não representam preço de compra ou venda de moeda.
- O pacote, as chaves de armazenamento e os cookies mantêm o prefixo técnico `aposenta`, do nome anterior. Trocar esse prefixo faria o app deixar de encontrar os planos já salvos no navegador.

## Limites do MVP

O cálculo serve para educação e planejamento inicial. Ele não implementa regras oficiais do INSS, tributação, taxas de produtos ou recomendações personalizadas. O armazenamento local não é criptografado e pode ser acessado por pessoas, extensões ou scripts com acesso ao perfil do navegador. As decisões e o bloqueio de publicação da beta estão em `docs/privacy/beta-readiness.md`.

## Próximas etapas sugeridas

1. Preencher o controlador e o contato reais, obter aprovação jurídica e só então definir `LEGAL_BETA_APPROVED=true`.
2. Validar a RLS da Sprint 6 com duas contas confirmadas no projeto hospedado.
3. Contratar ou integrar uma instituição receptora participante antes de conectar o Open Finance.
4. Definir resolução de conflitos antes de uma sincronização automática.
5. Importar histórico de contribuições e versionar regras do INSS.
6. Verificar disponibilidade de marca e domínio para Planejador Financeiro.

### Importação de extratos PDF TKB e Banco do Brasil

Orçamento, Contas e Análise de Extratos aceitam o PDF mensal da
Thurgauer Kantonalbank (TKB) e o modelo de conta corrente do Banco do Brasil,
além de TXT, CSV e OFX. A identificação do banco usa o conteúdo do PDF. Selecione o arquivo e confira a prévia antes de confirmar.
A leitura usa PDF.js local no navegador, sem envio do documento a serviços externos.
Orçamento aceita até 12 extratos por lote, com 1 MB e 2.000 movimentos por arquivo.
A conciliação em Contas mantém o limite de 1 MB e 100 movimentos. A análise de
extratos aceita até 2.000 movimentos e mantém a exigência de meses completos.

O leitor usa a data contábil da coluna Datum, a moeda da conta e as colunas
Belastung e Gutschrift. Ignora saldos, totais, dados de cartão e valores originais
em outras moedas. Ordens com vários pagamentos entram como um movimento pelo
total da ordem. Você pode revisar esses movimentos antes de confirmar.
PDFs digitalizados, protegidos por senha ou de outros modelos não são aceitos.

Para verificar a importação completa no navegador:

```sh
npm ci
npx playwright install chromium
npm run test:statement-browser
```

O teste inicia um servidor e banco temporários, usa um perfil de navegador novo
e importa um PDF TKB sintético. Verifica mapeamento de colunas, confirmação, exibição dos realizados,
persistência, duplicatas, rejeição de PDF inválido e nova tentativa. Também
simula um servidor sem o tipo MIME de módulos `.mjs`, que causava a falha de
carregamento do leitor. Não acessa os planos ou bancos usados pelo aplicativo.

### Classificação automática das categorias

Na importação do Orçamento, as descrições completas alimentam um classificador
bayesiano local, com vocabulário em português, alemão e inglês. Categorias válidas
informadas no arquivo prevalecem. Correções confirmadas têm preferência para
novas transações com a mesma descrição e tipo, inclusive categorias personalizadas.
A aplicação guarda a origem da categoria para não aprender com suas próprias
previsões automáticas. Nenhuma descrição segue para um serviço de IA.

A prévia prioriza casos ambíguos e permite corrigir a categoria diretamente.
A correção se aplica às descrições iguais no mesmo arquivo e só vira aprendizado
quando a importação é confirmada. Colunas reconhecidas ficam numa opção avançada.
Transferências possíveis, falta de evidência e categorias concorrentes recebem
um aviso de revisão, sem bloquear a importação. “Confiança alta” é um limiar
interno de classificação, não uma garantia estatística de acerto.

Método: [Naive Bayes multinomial e limites das estimativas de probabilidade](https://scikit-learn.org/stable/modules/naive_bayes.html).

### Importação de até 12 extratos por lote

Em Orçamento, selecione vários arquivos no mesmo seletor. A leitura classifica
cada extrato e atualiza a prévia durante o processamento. A confirmação só fica
disponível após concluir a leitura. A prévia mostra novos lançamentos, atualizações
e sobreposições entre arquivos. O ajuste de colunas é independente por extrato.

Movimentos previamente importados são atualizados mantendo o identificador,
a titularidade e as categorias corrigidas por você. A identificação usa a
referência bancária e a conta no OFX. Sem referência, usa data, tipo, moeda, valor
e descrição. Pagamentos iguais no mesmo arquivo permanecem distintos por
ocorrência, enquanto arquivos repetidos não multiplicam os registros. Arquivos
sem referência precisam manter esses dados para reconhecer uma reimportação.

As atualizações não consomem capacidade adicional. A confirmação valida todas
as linhas selecionadas e persiste o lote de uma vez. Erros de leitura, excesso
de capacidade ou falha de armazenamento não salvam parte do lote. A classificação
não envia arquivos para serviços externos.

### Visão anual e mensal do orçamento

Orçamento abre na aba Visão anual. Selecione o ano e alterne entre os meses
ou a comparação de cinco anos. Os cartões de Receitas, Despesas e Saldo
selecionam o indicador exibido. Cada período tem barras de Planejado e Realizado,
com a mesma escala e valores na moeda atual do aplicativo.

Passe o cursor sobre uma barra para conferir o total e a composição por categoria.
Selecione uma categoria para consultar os lançamentos. Clique ou use Enter para
fixar os detalhes, e Escape para fechar. A consulta também funciona por toque.
No celular, apenas a área do gráfico tem rolagem horizontal.

Os totais seguem as regras do acompanhamento mensal: valores anuais divididos
por 12, recorrências nos meses de vigência e eventuais no mês informado. Incluem
provisões anuais, compromissos e consórcios. A tela informa quantos meses têm
registros realizados e distingue períodos sem registros. Ocultar valores remove
o gráfico e sua composição da página.

Verificação com navegador, servidor e banco temporários:

```sh
npm run test:budget-browser
```

### Detecção automática do PDF Banco do Brasil

O leitor reconhece o modelo “Extrato de Conta Corrente”, com período, agência,
conta e tabela Dia/Lote/Documento/Histórico/Valor. Importa BRL, lê os sinais
(+) e (-), recompõe históricos que atravessam linhas e páginas e ignora linhas
de saldo e o resumo de aplicações. Confere cada saldo diário e o saldo final
contra os movimentos, em centavos. Extratos incompletos ou incoerentes são rejeitados.

As referências combinam conta, data, lote, documento e ocorrência. Assim,
prestações iguais com o mesmo número de documento continuam distintas e
a reimportação atualiza os registros. O seletor de Orçamento permite misturar
BB e TKB no mesmo lote de até 12 arquivos, sem escolher manualmente o banco.

Aplicações e resgates automáticos BB Rende Fácil ficam identificados na prévia
e não entram nas receitas e despesas do orçamento ou da análise. Todos os
movimentos continuam disponíveis na conciliação em Contas. Pix e transferências
para terceiros continuam na prévia para classificação, pois o histórico não
permite concluir que se trata de transferência entre contas próprias.

Verificação em navegador e dados temporários:

```sh
npm run test:bb-browser
```

O teste usa um PDF BB sintético de duas páginas. Também aceita o caminho de
um PDF deste modelo como argumento para verificar o documento anexado,
sem acessar planos ou bancos usados pelo aplicativo.

### Transferências próprias e Wise

Em Orçamento > Transferências, marque os extratos de contas da sua titularidade e clique em Salvar e conciliar. A identificação das contas fica salva para os próximos lotes. A associação considera saída e entrada em contas distintas, intervalo de até cinco dias e valores compatíveis. No câmbio, exige referência explícita compartilhada ou valor recebido identificado com a moeda no histórico. Preserva os valores bancários originais e mostra a taxa efetiva, sem estimar uma cotação para adivinhar pares.

Somente pares únicos são associados. Pagamentos Wise não são excluídos apenas pelo nome. Registros sem evidência suficiente permanecem no orçamento até revisão. Você pode confirmar Transferência entre minhas contas para excluir um movimento pendente, ou escolher Pagamento ou recebimento de terceiros para impedir associações futuras. A contraparte pode chegar em outro lote. Reimportar preserva as decisões, e alterações de valor ou remoção da contraparte recalculam a associação.

Tarifas em lançamentos separados permanecem despesas. Uma tarifa embutida é separada quando o histórico identifica seu valor e a moeda debitada. O orçamento contabiliza somente essa tarifa, mantendo o débito original para conferência bancária. Este fluxo concilia os registros importados do orçamento. A revisão de extratos em Contas continua usando os movimentos do livro de contas, sem criar movimentos ou alterar saldos por inferência.
