# Política de retenção do protótipo

## Regra atual

Os dados persistem localmente até uma das ações abaixo:

1. O usuário escolhe “Apagar dados deste navegador”.
2. O usuário limpa os dados do site no navegador.
3. O perfil do navegador é removido.

A aplicação não cria cópia no banco por padrão e não possui período automático de expiração.

Quando o usuário autoriza a cópia, ela permanece no SQLite do computador até a exclusão no Perfil. O registro de consentimento ocupa a mesma linha e é eliminado junto com a cópia. Backups criados com `npm run db:backup` precisam ser apagados pelo usuário.

## Exclusão

A exclusão tenta remover a chave atual e as oito chaves legadas. As tentativas são independentes para reduzir o risco de uma falha impedir a limpeza das outras chaves. Chaves que não pertencem ao Planejador Financeiro são preservadas.

A exclusão da cópia remove somente a linha do usuário autenticado e mantém os dados do navegador. A exclusão dos dados do navegador também não remove a cópia salva.

## Evolução necessária

A matriz aprovada para a beta deve definir prazos por categoria e finalidade, descarte de backups, registros mínimos de auditoria, exceções legais e verificação de conclusão da exclusão. A proposta operacional e o bloqueio de produção estão em `docs/privacy/beta-readiness.md`.
