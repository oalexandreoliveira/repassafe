# Publicação do vínculo entre aceite e versão das condições

Data: 02/12/2026, noite (horário de Fortaleza).
Origem: item 5 da [revisão independente de 10/11/2026](revisao-independente-fable-2026-11-10.md).

## O que foi publicado

- Commit `fb923ed` da `main` (PR #57).
- Supabase `gfcbnfzyucggdwjtybnm`: migration `20261202130000_substitution_terms_hash.sql`, aplicada
  depois das duas migrations do item 4 (PR #56), já presentes no banco. A versão foi ajustada de
  `20261202120000` para não colidir com a do item 4.
- Vercel: o Preview `repassafe-staging-bch3ixasa` (commit `fb923ed`) foi promovido e gerou o deploy
  de produção `repassafe-staging-gmj28bzno` (`dpl_8ZjXdFbwV1mCZfB7wPVyybRaGSvC`), que serve
  `www.repassafe.com.br`. Retorno disponível: `repassafe-staging-ks8hmd6j7`
  (`dpl_ikcNiQK9TDiJbdp4djRu9ncXZvVV`, deploy anterior, com o PR #56).
- Backup lógico antes da migration: `RepassafeSecureBackups\repassafe-staging-20261203T012207Z`
  (esquema, dados de `public` e `private`, papéis; `manifest.json` com SHA-256).
- Documentos legais: sem nova versão.

## O que muda para quem usa

- Quem assume vê, em "Confirmar condições", as condições congeladas na seleção, inclusive as
  observações operacionais, e a versão (sha256). O aceite e a recusa enviam esse hash.
- A coordenação vê a mesma versão no painel de aprovação; aprovar e rejeitar enviam o hash.
- Se a versão enviada não for a registrada, nada é gravado e a pessoa recebe o aviso para abrir o
  plantão de novo.
- Acordos novos geram documento 2.0, com o hash e o texto exato das condições aceitas. Os 2
  documentos 1.0 já existentes não mudaram.

## Antes

- CI do #57: `validate` (inclui `pnpm check` e build), `e2e`, `database` (pgTAP, lint, advisors e
  suíte PostgREST) e build da Vercel aprovados.
- Localmente, com as migrations do #56: `supabase test db` (561 asserções), `db lint`,
  `db advisors`, `test:postgrest` (8 testes, inclusive duas confirmações simultâneas pela API),
  `format:check`, `typecheck`, `lint`, 329 testes do `vitest`, `check:scope`, `check:scope:mvp`,
  `check:security` e `check:operations`.
- Telas S09 e painel da coordenação em `next dev` (webpack): sem rolagem horizontal a 375 e
  320 px, hash quebrando dentro do bloco, botões com 52 px, foco visível e ordem de tabulação
  correta. A captura de tela não estava disponível; a conferência foi feita pelo DOM.
- Banco publicado sem substituição pendente no momento da migration: nenhum aceite em andamento
  ficou no fluxo 1.0.

## Verificação em produção

- `/`, `/entrar`, `/plantoes` e `/api/health` respondem 200; `/api/ready` responde 401 sem o token
  de monitoramento, como antes; as prévias de `/dev/telas` respondem 404.
- No banco publicado: as 3 colunas novas de `substitutions`, os 4 gatilhos
  (`freeze_substitution_terms`, `substitution_terms_immutable`, `bind_agreement_accepted_terms`,
  `bind_substitution_terms`) e a guarda de `terms_hash` em
  `private.enforce_confirmation_business_rules()` estão presentes; 2 documentos 1.0, nenhum 2.0.
- O fluxo completo não foi exercitado em produção: acordos são imutáveis e o ambiente atende
  usuários reais. O primeiro aceite real gerará o primeiro documento 2.0.
