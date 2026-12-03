# Publicação: encerramento em revalidação, eventos financeiros e limite de publicações

Data: 03/12/2026, manhã (horário de Fortaleza).
Origem: itens 8, 10, 11 e 15 da [revisão independente de 10/11/2026](revisao-independente-fable-2026-11-10.md)
e o aviso de oferta livre apontado na análise de saúde de 02/12/2026.

## O que foi publicado

- Commit `06f2dbd` da `main` (PR #62).
- Supabase `gfcbnfzyucggdwjtybnm`: `20261203130000_review_minor_items.sql`.
  - Item 8: `private.process_closure_command` aceita parte com cadastro `pending`
    (revalidação); suspensão e rejeição seguem bloqueando.
  - Item 10: política de `external_agreement_events` passa a usar
    `private.external_can_read_event`; `payment_reported`, `received` e `disputed`
    só para as partes.
  - Item 11: gatilho `aab_limit_offer_publication` (30 publicações por hora por
    pessoa) e índice `workflow_commands_actor_command_created_idx`.
  - Aviso `offer.published` só para médicos aprovados com verificação vigente.
- App:
  - `/plantoes/[id]` e as ações de encerramento usam `requireProfessionalParty`:
    titular e substituto abrem o repasse e registram realização, avaliação,
    cancelamento e desistência com a verificação vencida ou em revalidação.
    Candidatura, seleção, aceite, edição e publicação mantêm a guarda estrita.
  - Mensagem própria para o limite de publicações (`publish_limit`).
  - Removidos `updateProfileAction`, `profileSchema` e `profile-form.tsx` (item 15).
- Vercel: o Preview `repassafe-staging-5pxcsog8a` (commit `06f2dbd`) foi promovido e
  gerou o deploy de produção `repassafe-staging-ik2kmo8lk`
  (`dpl_H3uq9k6mvRtJzGjtUatdogvwxNez`), que serve `www.repassafe.com.br`.
  Retorno disponível: `dpl_8ZjXdFbwV1mCZfB7wPVyybRaGSvC` (commit `fb923ed`, PR #57).

## Ordem

Migration antes da promoção. As duas versões do app funcionam com o banco novo: o
app anterior só bloqueava na tela quem agora pode encerrar e mostrava a mensagem
genérica em vez da de limite.

## Antes

- CI do PR #62 verde (validate, e2e, database).
- Supabase local descartável, migrations do zero: `supabase test db` com 22 arquivos
  e 602 testes; `db lint` sem erros; `db advisors` de segurança sem aviso novo.
- Vitest com 338 testes em 51 arquivos; formato, tipos, lint, auditoria estática,
  escopo e `next build`.
- Backup lógico do banco publicado em
  `C:\Users\Alexandre Oliveira\RepassafeSecureBackups\repassafe-staging-20261203T124217Z`
  (`schema.sql`, `data.sql`, `roles.sql` e `manifest.json` com SHA-256), feito
  minutos antes da migration.
- O esquema publicado continha uma vez cada trecho substituído pela migration.

## Depois

- `db push --dry-run`: banco em dia.
- Esquema publicado: encerramento aceitando `pending`, aviso restrito a médicos
  vigentes, `external_can_read_event` na política de eventos e o gatilho de limite.
- Site: `/api/health`, `/`, `/entrar`, `/cadastro`, `/termos` e `/privacidade` com 200;
  `/painel` e `/perfil` redirecionam para `/entrar`; `/plantoes/<id>` sem sessão
  redireciona para `/entrar?proximo=...`; `/admin` para `/mfa`.

## Não verificado

- Encerramento real por conta vencida ou em revalidação, leitura do aprovador num
  registro direto com pagamento e o limite de publicações no ambiente publicado (sem
  contas nesses estados). Coberto por `review_minor_items.sql`,
  `external_agreements.sql` e `tests/shift-party-access.test.ts`.

## Retorno

Promover de volta `dpl_8ZjXdFbwV1mCZfB7wPVyybRaGSvC` e, se preciso, uma migration
que restaure as definições anteriores de `process_closure_command`,
`notify_core_workflow_event` e da política de eventos (estão no `schema.sql` do
backup acima) e remova o gatilho de limite.
