# Publicação: agenda sincronizada (link de calendário)

Data: 03/12/2026, tarde (horário de Fortaleza).
Origem: primeira funcionalidade nova da análise de saúde de 02/12/2026, escolhida
pelo responsável em 03/12.

## O que foi publicado

- Commit `a55e2c4` da `main` (PR #74).
- Supabase `gfcbnfzyucggdwjtybnm`:
  - `20261203160000_agenda_feed.sql`: `private.agenda_feeds` (só o SHA-256 do código e
    a última leitura); ações da pessoa (`agenda_feed_issue`, `agenda_feed_revoke`,
    `agenda_feed_status`, lógica em `private`, invólucro em `public`, para
    `authenticated`); `public.agenda_feed_events` só para o `service_role`.
  - `20261203160100_legal_documents_2026_12_03.sql`: Termos e Política, versão
    2026-12-03 (link de calendário e registro de erros técnicos sem dados pessoais);
    a 2026-11-16 vale até 05/12/2026 0h em Fortaleza; aviso `legal.updated` na central
    para todos os titulares.
- App: `/agenda/sincronizar` (atalho na agenda), rota `/api/agenda-feed/<código>.ics`,
  prévias `/dev/telas/agenda-sincronizar`, `-gerado` e `-ativo`.
- Vercel: o Preview `repassafe-staging-q4czlzkuz` (commit `a55e2c4`) foi promovido e
  gerou o deploy de produção `repassafe-staging-1ytyzxqn0`
  (`dpl_6i2rpFunDtS9vKDzJX2VJHgcQsWG`), que serve `www.repassafe.com.br`.
  Retorno disponível: `dpl_13zrwSkioKrcu3XNjD5WJLHp9adk` (commit `f8e180a`, PR #72).

## Antes

- CI do PR #74 verde (validate, e2e, database).
- Supabase local descartável, migrations do zero: `supabase test db` com 24 arquivos e
  660 testes, incluindo `agenda_feed.sql`; `db lint` e `db advisors` sem achados. A
  auditoria estática pediu o padrão `private`/`public` para as ações da pessoa, como
  em `agenda_command`.
- Vitest com 391 testes; formato, tipos, lint, escopo, auditoria estática,
  `next build` e `check:csp`.
- Prévias abertas num build de produção local com `APP_ENV=staging`: sem
  transbordamento a 375 px, alvos de 52 px, endereços corretos e confirmação com foco
  no botão de confirmar.
- Backup lógico do banco publicado em
  `C:\Users\Alexandre Oliveira\RepassafeSecureBackups\repassafe-staging-20261203T173523Z`.

## Depois

- `db push --dry-run`: banco em dia.
- `/api/agenda-feed/<código aleatório>.ics` responde 404 (a função do banco
  respondeu; uma falha daria 503); código malformado, 404.
- `/agenda/sincronizar` sem sessão redireciona para `/entrar`; `/termos` e
  `/privacidade` mostram a versão de 03/12/2026.
- Logs da Vercel sem erros no novo deploy.

## Não verificado

- Gerar um link com sessão real e assiná-lo no Google Agenda ou no iPhone. Conferir
  no primeiro uso: os plantões aparecem, um plantão novo entra na atualização seguinte
  e "Desativar link" faz o calendário parar de receber.
- Aceite da versão 2026-12-03 num envio real de cadastro (coberto por
  `legal_version.sql`, `registration.sql` e `tests/legal-versions.test.ts`).

## Retorno

Promover de volta `dpl_13zrwSkioKrcu3XNjD5WJLHp9adk`. Sem o app novo, nenhum link é
gerado e a rota deixa de existir; as tabelas e funções podem ficar. A versão legal
2026-12-03 continua vigente no banco; para voltar à 2026-11-16 seria preciso uma
versão nova com aquele texto.
