# Modelo de ameaças do protótipo

## Escopo e ativos

O escopo inclui a aplicação, o armazenamento local, o backend de sessão e a cópia opcional no SQLite local. Os ativos são plano financeiro, fluxo de caixa, cenários, preferências, sessão, consentimento e arquivo exportado.

## Ameaças e controles

| Ameaça | Impacto | Controle atual | Risco restante |
| --- | --- | --- | --- |
| Injeção de script | leitura ou alteração dos dados locais | saída dinâmica escapada ou inserida com `textContent`, CSP | scripts permitidos na mesma origem ainda têm acesso |
| Extensão maliciosa | leitura do armazenamento | nenhum controle técnico confiável na aplicação | depende do navegador e das extensões instaladas |
| Dispositivo compartilhado | exposição do plano | ocultação visual e exclusão local | ocultar valores não é autenticação nem criptografia |
| Arquivo exportado exposto | divulgação dos dados | exportação iniciada pelo usuário e lista permitida de campos | proteção do arquivo depende do usuário e do sistema operacional |
| Clickjacking | indução a ações em página enquadrada | `frame-ancestors 'none'` e `X-Frame-Options: DENY` no servidor | o provedor de produção deve manter os cabeçalhos |
| Falha de armazenamento | retenção parcial ou perda | remoção independente e mensagem honesta de falha | restrições do navegador podem impedir a operação |
| Roubo de token por XSS | tomada de sessão | tokens em cookies `HttpOnly`, CSP e saída dinâmica escapada | scripts da origem ainda podem agir em nome do usuário |
| CSRF | ação não solicitada na conta | `SameSite=Lax` e validação exata de `Origin` em operações mutáveis | configuração incorreta de `APP_ORIGIN` bloqueia operações legítimas |
| Enumeração de conta | descoberta de e-mails cadastrados | respostas genéricas em cadastro, recuperação e falha de login | o cadastro com e-mail já usado falha com mensagem genérica |
| Força bruta | acesso indevido por tentativas repetidas | limite por endereço, rota e hash do e-mail normalizado | limitador em memória não cobre várias instâncias |
| Sessão expirada ou forjada | acesso indevido | sessão conferida no SQLite, tokens guardados como hash e com prazo | acesso ao arquivo do banco permite gerar novo código de recuperação |
| Acesso entre contas | exposição de dados financeiros | leitura e gravação filtradas pelo usuário da sessão | quem lê o arquivo do banco lê todos os planos, sem criptografia |
| Cópia sem consentimento | tratamento indevido | gravação manual, checkbox obrigatório e versão de consentimento validada no backend | XSS na origem pode agir em nome de uma sessão válida |
| Sobrescrita da cópia | perda de versão anterior | confirmação antes de atualizar ou restaurar | não há histórico nem resolução de conflitos nesta Sprint |
| Abuso da API de dados | custo e indisponibilidade | limite por usuário, limite de 16 MB e sessão obrigatória | limitador em memória não cobre várias instâncias |

## Premissas

- A autenticação é opcional e usa somente o SQLite deste computador.
- O plano financeiro continua local por padrão. A cópia no banco depende de ação e consentimento explícitos.
- `localStorage` é JSON legível e não oferece sigilo contra scripts da origem.
- CSP em meta não suporta `frame-ancestors`. Essa diretiva depende do cabeçalho HTTP.
- A CSP ainda permite estilos inline com `style-src 'unsafe-inline'`. Remover estilos inline é uma dívida de endurecimento.

## Pendências antes da ativação pública

- Autenticação multifator e gestão de sessões pelo usuário.
- Criptografar o banco local em repouso.
- Definir registros de auditoria e resposta a incidentes.
- Processo jurídico e operacional para direitos e retenção.
