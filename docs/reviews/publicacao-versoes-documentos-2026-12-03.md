# Publicação: texto de cada versão dos documentos guardado no banco

Data: 03/12/2026, manhã (horário de Fortaleza).
Origem: item 7 da [revisão independente de 10/11/2026](revisao-independente-fable-2026-11-10.md),
que seguia aberto.

## O que foi publicado

- Commit `31168a1` da `main` (PR #60).
- Supabase `gfcbnfzyucggdwjtybnm`: `20261203120000_legal_document_versions.sql`.
  - Tabela `private.legal_document_versions` com as versões 2026-09-29, 2026-11-15 e
    2026-11-16 dos Termos de uso e da Política de privacidade, texto exato e hash
    conferido pelo banco. Textos reconstruídos do histórico de `legal.ts` (commits
    `ddd2652`, `8c70aa8`, `8eb0b51`); os hashes coincidem com os que o app grava.
  - `registration_accept` só grava o aceite de versão aberta e com o hash do texto
    registrado; chave estrangeira `not valid` nos aceites (os anteriores não são
    reconferidos).
  - `registration_submit` passa a usar `private.legal_acceptance_valid`; não há mais
    versões nem datas fixas na função.
  - Gatilhos impedem alterar, apagar ou truncar versões publicadas.
- Vercel: sem nova promoção. O PR não muda o app; produção segue no deploy
  `dpl_8ZjXdFbwV1mCZfB7wPVyybRaGSvC` (commit `fb923ed`, PR #57), e não há mudança em
  `src/`, `public/`, `next.config.ts` ou dependências desde então.
- Documentos legais: sem nova versão e sem novo aceite para ninguém.

## Antes

- CI do PR #60 verde (validate, e2e, database).
- Supabase local descartável, migrations do zero: `supabase test db` com 21 arquivos e
  585 testes; `db lint` sem erros; `db advisors` de segurança sem aviso novo.
- Backup lógico do banco publicado em
  `C:\Users\Alexandre Oliveira\RepassafeSecureBackups\repassafe-staging-20261203T121341Z`
  (`schema.sql`, `data.sql`, `roles.sql` e `manifest.json` com SHA-256).
- `db push --dry-run`: só esta migration pendente. O dump do esquema publicado
  continha exatamente o trecho de `registration_submit` que a migration substitui.

## Depois

- `db push --dry-run`: banco em dia; `migration list` igual entre repositório e banco.
- Esquema publicado: tabela, chave estrangeira, os dois gatilhos e
  `registration_submit` com `private.legal_acceptance_valid`; nenhuma versão fixa
  restante na função.
- Site: `/api/health`, `/`, `/entrar`, `/cadastro`, `/termos` e `/privacidade` com
  200; `/painel` e `/cadastro/completar` redirecionam para `/entrar`.

## Não verificado

- Aceite e envio de cadastro reais no ambiente publicado (não foi criada conta). O
  caminho está coberto por `legal_version.sql`, `registration.sql` e
  `review_blockers.sql`.

## Retorno

Uma migration que remova a chave estrangeira e volte `registration_accept` e
`registration_submit` às definições anteriores (estão no `schema.sql` do backup acima).
A tabela pode ficar, sem efeito. Restaurar o backup inteiro só em último caso, porque
desfaz os cadastros e aceites feitos depois dele.
