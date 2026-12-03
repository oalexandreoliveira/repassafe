# Publicação: service_role só lê evidências, auditoria e comandos

Data: 02/12/2026, noite (horário de Fortaleza).
Origem: item 4 da [revisão independente de 10/11/2026](revisao-independente-fable-2026-11-10.md)
(backlog P0-04), que seguia aberto.

## O que foi publicado

- Commit `a376fb4` da `main` (PR #56).
- Supabase `gfcbnfzyucggdwjtybnm`, em duas etapas:
  1. `20261202120000_service_role_evidence_privileges.sql`: função
     `public.record_audit_event` (delega a `private.record_audit_event`,
     `security definer`, só os 19 eventos do servidor); `service_role` só com
     `SELECT` em `shift_agreements`, `agreement_documents`,
     `agreement_evidence_events`, `agreement_payment_events`,
     `external_agreements`, `external_agreement_events`, `workflow_commands`,
     `closure_commands`, `substitutions`, `shift_completions`,
     `shift_occurrences` e `notifications`; gatilho `BEFORE TRUNCATE` nessas
     tabelas e em `audit_events`; fila `agreement_email_deliveries` só com as
     colunas da tentativa; tabelas novas de `public` só com `SELECT` para o
     `service_role`; acordo externo em situação final imutável.
  2. `20261202120100_service_role_audit_events_read_only.sql`: `audit_events`
     só com `SELECT` para o `service_role`.
- Vercel: o build de Preview `repassafe-staging-im94izjil` (commit `a376fb4`)
  foi promovido e gerou o deploy de produção `repassafe-staging-ks8hmd6j7`
  (`dpl_ikcNiQK9TDiJbdp4djRu9ncXZvVV`), que serve `www.repassafe.com.br`.
  Retorno disponível: `repassafe-staging-c0ts8ckxs` (deploy anterior, commit
  `3e00195`, PR #55).
- Documentos legais: sem nova versão.

## Ordem

A versão anterior do app gravava a auditoria de login e cadastro direto em
`audit_events`. Para não haver janela com login quebrado: primeira migration
(a escrita direta ainda valia e a função já existia), promoção na Vercel,
segunda migration. A primeira foi aplicada a partir de uma cópia das
migrations sem a segunda.

## Antes

- Backup lógico do banco publicado em
  `C:\Users\Alexandre Oliveira\RepassafeSecureBackups\repassafe-staging-20261203T010256Z`
  (esquema, dados de `public` e `private`, papéis; `manifest.json` com SHA-256).
- CI do #56: `validate`, `e2e`, `database` (pgTAP e PostgREST) e build da
  Vercel aprovados.
- Localmente: `format:check`, `typecheck`, `lint`, 309 testes do `vitest`,
  `check:scope`, `check:scope:mvp`, `check:security`, `check:operations`;
  `supabase test db` num banco recriado (20 arquivos, 507 asserções);
  `pnpm test:postgrest` (7 testes, incluindo o envio das duas filas de e-mail
  e o `recordAuditEvent` real pela API).

## Verificação em produção

- Banco, depois da primeira etapa: função criada, 13 gatilhos de TRUNCATE,
  nenhuma escrita do `service_role` nas 12 tabelas e `audit_events` ainda
  gravável.
- Banco, no fim: nenhuma das 13 tabelas com `INSERT`, `UPDATE`, `DELETE` ou
  `TRUNCATE` para o `service_role`, todas com `SELECT`; `record_audit_event`
  executável pelo `service_role` e não por `authenticated`; fila dos acordos
  sem `INSERT/DELETE/TRUNCATE` e com `UPDATE` de `state`; última migration
  `20261202120100`.
- `/`, `/repasse-de-plantao`, `/entrar`, `/lista-de-espera`, `/sitemap.xml`,
  `/robots.txt`, `/opengraph-image` e `/api/health` 200; `/api/ready` 401 sem
  token; `/api/jobs/agreement-emails` 401 sem token; `/painel` sem sessão leva
  a `/entrar`.

## Limites

- Sem login em produção: não havia eventos de login nem itens nas filas de
  e-mail nos dias anteriores, então o caminho novo da auditoria e das filas não
  foi observado com uso real; ele está coberto pelos testes PostgREST.
- `pilot_funnel_events` (métricas do piloto) continua gravável pelo
  `service_role`; não fazia parte do item 4.
