# Inventário de dados do protótipo

| Categoria | Classificação | Origem | Exemplos | Finalidade | Retenção e eliminação |
| --- | --- | --- | --- | --- | --- |
| Plano financeiro | dado pessoal financeiro | usuário | idade, patrimônio, aporte, renda alvo, benefício esperado | calcular a projeção | local até exclusão pelo usuário ou navegador |
| Carteira de investimentos | dado pessoal financeiro | usuário | nome escolhido, classe, saldo, aporte, tipo de taxa, rendimento, referência do CDI e liquidez declarada por investimento | calcular a projeção de cada saldo, explicar o impacto dos rendimentos e classificar a liquidez | local e na cópia salva até a exclusão correspondente |
| Investimentos encerrados | dado pessoal financeiro | usuário | nome, classe, moeda, data e valor do resgate final, destino e saldos anteriores | manter o histórico da carteira depois de um resgate total | local e na cópia salva até o usuário apagar do histórico ou excluir os dados |
| Contas manuais | dado pessoal financeiro | usuário | nome, moeda, saldo e data inicial, entradas, saídas e valores de origem e destino de transferências | calcular saldo por conta sem dupla contagem no orçamento | local e na cópia salva até exclusão correspondente |
| Fluxo de caixa | dado pessoal financeiro | usuário | lançamentos planejados ou realizados, descrições, valores, moedas, categorias, frequências, prazos, mês consultado, mês de aposentadoria confirmado, vínculos de término de receitas e reserva | calcular saldo, desvios e aporte sustentável | local até exclusão pelo usuário ou navegador |
| Arquivo de extrato | dado pessoal financeiro | usuário | texto com datas, descrições e valores | revisar e criar lançamentos locais | lido na memória do navegador até confirmar ou cancelar, sem upload ou retenção do arquivo original |
| Premissas | dado pessoal inferido para o plano | usuário | retorno real, inflação esperada, taxa de retirada e idade de aposentadoria | converter taxas e executar cenários | local até exclusão pelo usuário ou navegador |
| Cenários | dado pessoal financeiro e metadado | usuário e aplicação | nome, data, plano, orçamento e moeda | comparar e restaurar alternativas | local até exclusão pelo usuário ou navegador |
| Moedas e categorias | dado financeiro contextual | usuário | BRL, EUR, USD, CHF e categorias personalizadas | classificar e consolidar montantes | local e na cópia salva até a exclusão correspondente |
| Cotação cambial | dado público | Banco Central Europeu | taxa, data, fonte e horário de consulta | converter totais para a moeda da visão geral | cache no servidor por seis horas e cópia junto ao estado financeiro |
| Preferências | dado de uso local | usuário e aplicação | ocultar valores, lembrete, período do gráfico | personalizar a interface | local até exclusão pelo usuário ou navegador |
| Metadados técnicos | dado técnico local | aplicação | versão, modo de demonstração, última atualização | validar e migrar o estado | local até exclusão pelo usuário ou navegador |
| Identidade | dado pessoal | usuário | e-mail e identificador de usuário | criar e identificar a conta | SQLite deste computador, sem exclusão de conta pela interface |
| Autenticação | credencial e metadado de segurança | usuário e aplicação | hash da senha, hash do código de recuperação e hash dos tokens de sessão | autenticar, renovar e proteger a sessão | SQLite deste computador, sem exclusão de conta pela interface |
| Cópia financeira salva | dado pessoal financeiro | usuário e aplicação | moedas, cotação, categorias, plano, fluxo de caixa e até três cenários | permitir restauração manual | SQLite deste computador até a exclusão da cópia no Perfil |
| Consentimento de sincronização | metadado de conformidade | usuário e aplicação | versão e data do consentimento | registrar a autorização da cópia | mesma linha da cópia financeira até a exclusão da cópia |

Contas, sessões e a cópia autorizada ficam no SQLite do computador que executa o aplicativo. O documento financeiro não contém e-mail, senha ou token, mas fica vinculado ao identificador da conta e não é anônimo. A cópia depende de consentimento explícito. A eliminação local e a exclusão da cópia são ações separadas. O servidor consulta somente o arquivo público de cotações do BCE. Ele não encaminha lançamentos, identificadores de conta ou conteúdo financeiro.

## Chaves técnicas

- Histórico local: `aposenta-plus-data-history-v1`, até três documentos financeiros sanitizados e 50 eventos contendo operação, resultado e data. Não enviado na sincronização. Removido na exclusão local ou pelo controle de histórico no Perfil.

- Atual: `aposenta-plus-state-v9`.
- Legadas durante migração: `aposenta-plus-state-v8`, `aposenta-plus-state-v7`, `aposenta-plus-state-v6`, `aposenta-plus-state-v5`, `aposenta-plus-state-v4`, `aposenta-plus-state-v3`, `aposenta-plus-state-v2` e `aposenta-plus-state-v1`.
- Tamanho da letra: `aposenta-plus-text-size-v1`. Preferência deste navegador, sem dado pessoal. Não entra na cópia salva e é removida na exclusão local.
- Marcador técnico sem dados financeiros: `aposenta-plus-deleted-v1`. Mantém a tela vazia após a exclusão até o usuário escolher carregar a demonstração.

O protótipo não coleta nome civil, CPF, dados do Meu INSS ou dados por API do Open Finance. O importador lê o TXT no navegador, mostra a prévia e persiste apenas os lançamentos confirmados. A senha passa pelo backend, que guarda somente um hash com sal (scrypt).
