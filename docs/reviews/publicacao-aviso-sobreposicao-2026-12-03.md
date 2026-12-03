# Publicação: aviso de horário sobreposto antes de assumir

Data: 03/12/2026, manhã (horário de Fortaleza).
Origem: prioridade da análise de saúde de 02/12/2026. A agenda já marcava
sobreposição, mas o fluxo de repasse não avisava no momento de assumir.

## O que foi publicado

- Commit `b70d624` da `main` (PR #68). Sem migration.
- Aviso "Horário sobreposto a outro plantão seu" com nome, dia, horário e link de cada
  plantão em conflito:
  - no detalhe do plantão (`/plantoes/[id]`), para quem ainda pode se candidatar;
  - em "Confirmar condições" (`/plantoes/[id]/condicoes`), para o substituto
    selecionado.
- Considera os plantões em que a pessoa trabalha na agenda (anotações próprias,
  repasses assumidos e acordos registrados), sem os repassados, cancelados ou
  entregues, pela mesma regra da agenda (`isWorkingShift`, `shiftsOverlapping`). Lê
  o mês anterior ao início para plantões noturnos. Não bloqueia; falha de leitura não
  mostra aviso.
- Tela de desenvolvimento `/dev/telas/s03-sobreposto`.
- Vercel: o Preview `repassafe-staging-o2o8wfkzx` (commit `b70d624`) foi promovido e
  gerou o deploy de produção `repassafe-staging-641ggxo72`
  (`dpl_FGoJL9E3h3YWy347HuF24XLNbXgf`), que serve `www.repassafe.com.br`.
  Retorno disponível: `dpl_BdnBU5uTQq42DRQBtZdUw23HXX88` (commit `9504ddf`, PR #66).

## Antes

- CI do PR #68 verde (validate, e2e, database).
- Vitest com 354 testes em 54 arquivos, incluindo `tests/schedule-conflicts.test.tsx`;
  formato, tipos, lint, escopo, auditoria estática e `next build`.

## Depois

- Site: `/api/health`, `/`, `/entrar`, `/cadastro` e `/termos` com 200; `/painel`
  redireciona para `/entrar`; `/plantoes/<id>` e `/plantoes/<id>/condicoes` sem sessão
  redirecionam para `/entrar?proximo=...`; `/agenda` sem sessão mostra o carregamento e
  redireciona para `/entrar` (comportamento existente desde o PR #40); `/dev/telas/...`
  responde 404 em produção.

## Não verificado

- O aviso com sessão e agenda reais, e no navegador local: o `next dev` já em execução
  nesta máquina aponta para a versão anterior do Next e responde 500.
- Tempo de resposta do detalhe do plantão para quem pode se candidatar: a página lê a
  agenda de até três meses em paralelo. Acompanhar nos logs da Vercel.

## Retorno

Promover de volta `dpl_BdnBU5uTQq42DRQBtZdUw23HXX88`. Não há mudança de banco.
