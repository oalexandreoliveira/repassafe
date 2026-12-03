# Publicação: avisos de plantões por preferência

Data: 03/12/2026, tarde (horário de Fortaleza).
Origem: terceira funcionalidade nova da análise de saúde de 02/12/2026. Produto em
`docs/product/offer-alerts.md`.

## O que foi publicado

- Commit `51f7dec` da `main` (PR #78).
- Supabase `gfcbnfzyucggdwjtybnm`: `20261203170000_offer_alerts.sql`
  (`private.offer_alert_preferences`, `private.offer_alert_matches`,
  `offer_alerts_save`/`offer_alerts_read` e o filtro no aviso `offer.published` de
  `private.notify_core_workflow_event`).
- App: `/notificacoes/preferencias` e o atalho "Escolher avisos de plantões" na
  central (só médicos); prévias `/dev/telas/avisos-plantoes` e `-escolhidos`.
- Vercel: o Preview `repassafe-staging-hmmqw9n2s` (commit `51f7dec`) foi promovido e
  gerou o deploy de produção `repassafe-staging-pwv0pj7b2`
  (`dpl_64rrFH5HM1JhwDdkcbFte36cCjk6`), que serve `www.repassafe.com.br`.
  Retorno disponível: `dpl_Bt4MXnGVsGhQVnx3GB1RTjdUD8sP` (commit `6d50b74`, PR #76).

## Antes

- CI do PR #78 verde (validate, e2e, database).
- Supabase local descartável, migrations do zero: `supabase test db` com 25 arquivos e
  682 testes, incluindo `offer_alerts.sql`; `db lint` e `db advisors` sem achados.
- Vitest com 409 testes; formato, tipos, lint, escopo, auditoria estática,
  `next build` e `check:csp`.
- Prévias num build de produção local: sem transbordamento a 375 px, valores salvos
  marcados, rótulos de seleção com alvo de toque acima de 44 px.
- Backup lógico do banco publicado em
  `C:\Users\Alexandre Oliveira\RepassafeSecureBackups\repassafe-staging-20261203T183411Z`;
  o esquema publicado continha uma vez o trecho do aviso alterado pela migration.

## Depois

- `db push --dry-run`: banco em dia. O esquema publicado tem a tabela e o aviso
  `offer.published` com `private.offer_alert_matches`.
- Site: `/api/health`, `/` e `/entrar` com 200; `/notificacoes`,
  `/notificacoes/preferencias` e `/agenda/relatorio` sem sessão redirecionam para
  `/entrar`.

## Não verificado

- Salvar preferências com sessão real e receber (ou não) o aviso de uma oferta
  publicada no ambiente. Sem preferências salvas, o comportamento é o anterior.

## Retorno

Promover de volta `dpl_Bt4MXnGVsGhQVnx3GB1RTjdUD8sP`. O filtro no banco continua
valendo sem o app novo, mas só afeta quem tem preferências salvas; para removê-lo, uma
migration que volte o trecho do aviso ao texto anterior (está no `schema.sql` do
backup acima).
