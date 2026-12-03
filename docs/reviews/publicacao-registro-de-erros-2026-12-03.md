# Publicação: registro de erros do servidor e do navegador

Data: 03/12/2026, manhã (horário de Fortaleza).
Origem: última prioridade da análise de saúde de 02/12/2026. Decisões do responsável
em 03/12: sem fornecedor novo; erros nos logs da Vercel e no Supabase (a Vercel no
plano Hobby guarda logs por 1 hora e não tem alertas).

## O que foi publicado

- Commit `f8e180a` da `main` (PR #72).
- Supabase `gfcbnfzyucggdwjtybnm`: `20261203150000_app_errors.sql`.
  - `private.app_errors`, gravada só por `public.record_app_error` (`service_role`),
    no máximo 20 vezes o mesmo erro a cada 10 minutos.
  - `public.app_error_summary` para a administração.
  - `private.purge_app_errors` e o job `purge-app-errors` (diário, 06:30 UTC),
    retenção de 90 dias.
- App:
  - `src/instrumentation.ts` (`onRequestError`) para erros do servidor;
  - `ClientErrorReporter` no layout raiz e nas telas de erro da agenda e dos acordos,
    com `POST /api/client-errors` (só o próprio site, até 4 KB, 30 envios a cada 10
    minutos por IP);
  - `src/lib/observability/scrub.ts` tira e-mail, identificador, CPF, telefone e
    token das mensagens e identificadores das rotas;
  - `/admin/operacao` mostra "Erros da aplicação nos últimos 7 dias";
  - `docs/operations/monitoring.md` atualizado.
- Vercel: o Preview `repassafe-staging-2pxfeafm1` (commit `f8e180a`) foi promovido e
  gerou o deploy de produção `repassafe-staging-g8ebebzy5`
  (`dpl_13zrwSkioKrcu3XNjD5WJLHp9adk`), que serve `www.repassafe.com.br`.
  Retorno disponível: `dpl_71qp7W8CLaiC9NHfjitneHPNpCNN` (commit `a47ca13`, PR #70).
- Política de privacidade: sem mudança (sem fornecedor novo e sem dados pessoais nas
  mensagens).

## Antes

- CI do PR #72 verde (validate, e2e, database). O primeiro push foi barrado pela
  proteção de segredos do GitHub por um valor fictício no teste com formato de chave
  da Stripe; o valor foi trocado antes de qualquer envio, sem liberar o bloqueio.
- Supabase local descartável, migrations do zero: `supabase test db` com 23 arquivos e
  625 testes, incluindo `app_errors.sql`; `db lint` e `db advisors` sem achados.
- Vitest com 382 testes; formato, tipos, lint, escopo, auditoria estática,
  `next build` e `check:csp`.
- Build de produção local: a rota responde 204 para a mesma origem e 403 para outra
  origem ou sem origem; o log sai com a rota sem identificador e a mensagem limpa.
- Backup lógico do banco publicado em
  `C:\Users\Alexandre Oliveira\RepassafeSecureBackups\repassafe-staging-20261203T142418Z`.

## Depois

- `db push --dry-run`: banco em dia.
- Site: `/api/health`, `/` e `/entrar` com 200; `/painel` redireciona; `/entrar` segue
  com nonce em 15 de 15 scripts e sem erros no console, sem envios ao registro numa
  carga normal.
- `POST /api/client-errors` de outra origem: 403. Um erro de teste da mesma origem
  (rota `/dev/teste-publicacao`, tipo `PublishCheck`, 14:29 UTC) apareceu nos logs da
  Vercel como `app.error.client` e sem `app.error.persist_failed`, ou seja, gravado no
  banco. Ele aparece na lista de `/admin/operacao` e sai na limpeza de 90 dias.

## Não verificado

- A tela `/admin/operacao` com sessão administrativa (exige MFA).
- Um erro real do servidor no ambiente publicado (o caminho está coberto por
  `tests/error-tracking.test.ts` e pelo mesmo `reportAppError` verificado acima).

## Retorno

Promover de volta `dpl_71qp7W8CLaiC9NHfjitneHPNpCNN`. A tabela e as funções podem
ficar: sem o app novo, nada grava nelas.
