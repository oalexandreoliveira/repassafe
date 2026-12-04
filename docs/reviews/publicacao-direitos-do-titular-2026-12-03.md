# Publicação: direitos do titular em autoatendimento

Data: 03/12/2026, noite (horário de Fortaleza).
Origem: quinta funcionalidade nova da análise de saúde de 02/12/2026. Produto em
`docs/product/privacy-self-service.md`.

## O que foi publicado

- Commit `952dbd2` da `main` (PR #82).
- Supabase `gfcbnfzyucggdwjtybnm`: `20261203180000_profile_status_closed.sql`
  (situação `closed`) e `20261203180100_privacy_self_service.sql`
  (`private.account_closure_requests`, `privacy_export`, `account_closure_status`,
  `account_closure_request`, `account_closure_cancel`, `account_closure_queue`,
  `account_close` e o modelo `account_closed` na fila de e-mails críticos).
- App: `/perfil/dados` ("Seus dados"), com atalhos em "Meu perfil" e em `/suporte`;
  `POST /perfil/dados/exportar`; fila "Pedidos de encerramento de conta" em
  `/admin/suporte`; prévias `/dev/telas/perfil-dados`, `-pendencias` e `-pedido`.
- Vercel: o Preview `repassafe-staging-9ny79dyo6` (`dpl_5ayKouYkPTjcaJrhoQsPut1W2SWp`,
  commit `952dbd2`) foi promovido e gerou o deploy de produção
  `repassafe-staging-7smf744u8` (`dpl_3WCqQJMypzfhwYW75MNSJN5wWL5o`), que serve
  `www.repassafe.com.br`. Retorno disponível: `dpl_7xMgUnZ1Hd7qkYuk3oLv6d5i6dWu`
  (commit `37bed8e`, PR #80).

## Antes

- CI do PR #82 verde (validate, e2e, database).
- Supabase local descartável, migrations do zero: `supabase test db` com 26 arquivos
  e 735 testes, incluindo `privacy_self_service.sql` (53); `db lint` e
  `db advisors` sem achados.
- Integração local com supabase-js: exportação, pedido, recusa da conclusão pelo
  próprio titular, conclusão pela administração, bloqueio do login (`user_banned` ao
  renovar a sessão e ao entrar) e e-mail `account_closed` na fila. O provedor
  responde `user_banned` mesmo com senha errada; por isso o login mantém a mensagem
  genérica.
- Vitest com 438 testes; formato, tipos, lint, escopo, auditoria estática,
  prontidão operacional, `next build` e `check:csp`.
- Prévias num build de produção local a 375 px e 1024 px: sem transbordamento,
  alvos de 44 a 52 px, foco no botão de confirmação, alerta de sessão terminada no
  download sem sessão.
- Backup lógico do banco publicado em
  `C:\Users\Alexandre Oliveira\RepassafeSecureBackups\repassafe-staging-20261203T225844Z`
  (esquema, dados e papéis, com manifesto SHA-256). `migration list --linked`
  conferido antes: banco em `20261203170000`, sem migrations de outras sessões.

## Depois

- `db push --dry-run`: banco em dia.
- Site: `/api/health`, `/`, `/entrar` e `/suporte` com 200; `/perfil/dados` e
  `/perfil` sem sessão redirecionam para `/entrar`; `/admin/suporte` sem sessão vai
  para `/mfa`, como antes. `POST /perfil/dados/exportar` sem origem responde 403,
  do próprio site sem sessão responde 401 e `GET` responde 405. `/perfil/dados`
  com CSP com nonce.

## Não verificado

- Baixar os dados e pedir o encerramento com sessão real no ambiente publicado.
- Concluir um encerramento real: bloqueio do login, remoção da foto no
  armazenamento e envio do e-mail pelo provedor.

## Retorno

Promover de volta `dpl_7xMgUnZ1Hd7qkYuk3oLv6d5i6dWu`. As migrations são aditivas e
o app anterior não as usa; a fila de e-mails ganhou só um modelo novo. Para desfazer
no banco, uma migration que remova as funções e a tabela e volte
`private.queue_critical_notification_email` e a restrição de modelos ao texto do
`schema.sql` do backup acima. O valor `closed` do tipo não pode ser removido sem
recriar o tipo; sem uso, ele não altera nada.

## Pendente

- Nova versão da Política de privacidade e dos Termos citando a página e a regra do
  encerramento (os textos de 03/12/2026 continuam corretos).
