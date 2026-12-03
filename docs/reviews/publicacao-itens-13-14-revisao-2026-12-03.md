# Publicação: data na cadeia, aviso de pacientes e cores de status

Data: 03/12/2026, manhã (horário de Fortaleza).
Origem: itens 13 e 14 da [revisão independente de 10/11/2026](revisao-independente-fable-2026-11-10.md).

## O que foi publicado

- Commit `53ce5f4` da `main` (PR #64). Sem migration.
- Item 14, seguindo `design/DESIGN.md`:
  - "Observações operacionais" e "Descreva a divergência" do registro direto exibem
    a frase fixa sobre dados de pacientes como dica ligada ao campo
    (`aria-describedby`), em vez de "(sem dados de pacientes)" no rótulo.
  - "Resposta às correções" do cadastro anuncia o mesmo aviso.
  - A situação do acordo direto, na lista e no registro, usa o `StatusChip` com a cor
    da tabela de status (`agreementStatusTones`), sempre com o rótulo em texto.
- Item 13: a verificação da cadeia do mural (`/acordos/[id]`) confere também
  `occurred_at` contra o conteúdo com hash, comparando o instante.
- Vercel: o Preview `repassafe-staging-ivesyvvas` (commit `53ce5f4`) foi promovido e
  gerou o deploy de produção `repassafe-staging-2uen1elv8`
  (`dpl_2pwUN5zaB8yB4Uv6GWbczHXA5anA`), que serve `www.repassafe.com.br`.
  Retorno disponível: `dpl_H3uq9k6mvRtJzGjtUatdogvwxNez` (commit `06f2dbd`, PR #62).

## Antes

- CI do PR #64 verde (validate, e2e, database).
- Vitest com 342 testes em 52 arquivos, incluindo
  `tests/agreement-status-and-notice.test.tsx` e o caso de data alterada em
  `tests/agreement-document-page.test.tsx`; formato, tipos, lint, escopo, auditoria
  estática e `next build`.
- O Node lê com o mesmo valor os formatos de data do Postgres
  (`2026-09-24T12:33:52.123456-03:00`) e da API (`...+00:00`), então registros
  íntegros não passam a ser acusados de divergência.

## Depois

- Site: `/api/health`, `/`, `/entrar`, `/cadastro`, `/termos` e `/privacidade` com 200;
  `/painel`, `/acordos/registrados`, `/acordos/registrados/novo` e
  `/cadastro/completar` redirecionam para `/entrar`; `/acordos/<id>` sem sessão
  redireciona para `/entrar?proximo=...`; `/api/ready` sem token responde 401.

## Não verificado

- As telas do acordo direto e do registro do mural com sessão (não há conta de teste
  no ambiente publicado). Conferir no próximo uso real que um registro íntegro segue
  com o selo "Imutável" e que o chip de situação aparece na lista de acordos.

## Retorno

Promover de volta `dpl_H3uq9k6mvRtJzGjtUatdogvwxNez`. Não há mudança de banco a
desfazer.
