# Publicação: painel de cobertura dos grupos

Data: 03/12/2026, tarde (horário de Fortaleza).
Origem: quarta funcionalidade nova da análise de saúde de 02/12/2026. Produto em
`docs/product/coverage-panel.md`.

## O que foi publicado

- Commit `37bed8e` da `main` (PR #80).
- Supabase `gfcbnfzyucggdwjtybnm`: nada. O painel lê com a sessão da própria pessoa,
  sob as regras de acesso existentes; sem migration nem função nova.
- App: `/cobertura` (só aprovadores ativos; sem vínculo, volta para `/painel`), com
  decisões pendentes, plantões sem substituto nos próximos 14 dias e contagem de
  repasses confirmados. Atalhos no painel inicial e no mural (só aprovadores).
  `/cobertura` entrou nas rotas com nonce da CSP. Prévias `/dev/telas/cobertura` e
  `/dev/telas/cobertura-vazia`.
- Vercel: o Preview `repassafe-staging-lqo8nmpv7` (`dpl_EwsWGAV2FrpzsDNohYwxdFh4jQq7`,
  commit `37bed8e`) foi promovido e gerou o deploy de produção
  `repassafe-staging-kpc5fajmd` (`dpl_7xMgUnZ1Hd7qkYuk3oLv6d5i6dWu`), que serve
  `www.repassafe.com.br`. Retorno disponível: `dpl_64rrFH5HM1JhwDdkcbFte36cCjk6`
  (commit `51f7dec`, PR #78).

## Antes

- CI do PR #80 verde (validate, e2e, database).
- Vitest: 10 testes novos em `tests/coverage.test.tsx` (prazos, urgência,
  carregamento simulado, tela e atalho no mural). Na suíte completa, três testes de
  outras telas estouraram 5 s com a máquina carregada e passaram reexecutados.
- Formato, tipos, lint, escopo, auditoria estática, `next build` e `check:csp`.
- Prévias num build de produção local a 375 px e 1024 px: sem transbordamento, alvos
  de 44 a 52 px, contraste de 6,6:1 (ajuda) e 8,5:1 (prazo urgente). Sem sessão,
  `/cobertura` redireciona para `/entrar` com nonce na CSP.
- Regra conferida no banco: repasses do mural sem decisão se encerram no início do
  plantão; acordos registrados em aprovação não se encerram e ficam na lista.

## Depois

- Site: `/api/health`, `/` e `/entrar` com 200; `/cobertura` e `/painel` sem sessão
  redirecionam para `/entrar` (307); `/plantoes` sem sessão redireciona para `/entrar`
  pela tela de carregamento, como antes; `/dev/telas/cobertura` com 404 em produção.
- `/cobertura` responde com CSP com nonce.

## Não verificado

- O painel com sessão real de aprovador e dados do ambiente publicado.

## Retorno

Promover de volta `dpl_64rrFH5HM1JhwDdkcbFte36cCjk6`. Não há mudança no banco a
desfazer.
