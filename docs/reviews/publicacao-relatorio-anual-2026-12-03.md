# Publicação: relatório anual de pagamentos da agenda

Data: 03/12/2026, tarde (horário de Fortaleza).
Origem: segunda funcionalidade nova da análise de saúde de 02/12/2026.

## O que foi publicado

- Commit `6d50b74` da `main` (PR #76). Sem migration e sem mudança de texto legal.
- `/agenda/relatorio?ano=AAAA` (atalho "Relatório anual de pagamentos" na agenda):
  totais do ano e de cada mês (recebido, a receber, vencido sem confirmação, a pagar e
  pago) pelo mês da data-limite, com a regra do resumo do mês.
- `/agenda/relatorio/csv?ano=AAAA`: planilha com uma linha por pagamento, em formato
  brasileiro (ponto e vírgula, vírgula decimal, UTF-8 com BOM) e células protegidas
  contra fórmula; 503 se a agenda não carregar inteira.
- `loadAgendaShifts` passou a usar `loadAgendaShiftsBetween`; `loadAgendaYear` lê o ano.
- Prévias `/dev/telas/agenda-relatorio` e `-vazio`.
- Vercel: o Preview `repassafe-staging-qultuxupk` (commit `6d50b74`) foi promovido e
  gerou o deploy de produção `repassafe-staging-c5fe3sj2n`
  (`dpl_Bt4MXnGVsGhQVnx3GB1RTjdUD8sP`), que serve `www.repassafe.com.br`.
  Retorno disponível: `dpl_6i2rpFunDtS9vKDzJX2VJHgcQsWG` (commit `a55e2c4`, PR #74).

## Antes

- CI do PR #76 verde (validate, e2e, database).
- `tests/agenda-report.test.tsx` (8 testes); Vitest com 399 testes; formato, tipos,
  lint, escopo, auditoria estática, `next build` e `check:csp`.
- Prévias abertas num build de produção local: sem transbordamento a 375 px, botão de
  download de 52 px, totais e meses corretos.

## Depois

- `/agenda/relatorio` e `/agenda/relatorio/csv` sem sessão redirecionam para
  `/entrar` (nada é entregue sem login).
- `/api/health`, `/`, `/entrar` e `/agenda` normais; o link de calendário desconhecido
  segue respondendo 404.
- Logs da Vercel sem erros no novo deploy.

## Não verificado

- O relatório e a planilha com uma agenda real: abrir o ano corrente, conferir os
  totais com o resumo de um mês e abrir a planilha no Excel ou no Google Planilhas.

## Retorno

Promover de volta `dpl_6i2rpFunDtS9vKDzJX2VJHgcQsWG`. Não há mudança de banco.
