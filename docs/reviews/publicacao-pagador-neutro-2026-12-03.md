# Publicação: pagador neutro nos acordos do mural sem data-limite

Data: 03/12/2026, manhã (horário de Fortaleza).
Origem: item 12 da [revisão independente de 10/11/2026](revisao-independente-fable-2026-11-10.md),
decidido pelo responsável em 03/12/2026: rótulo neutro.

## O que foi publicado

- Commit `9504ddf` da `main` (PR #66).
- Supabase `gfcbnfzyucggdwjtybnm`: `20261203140000_legacy_agreement_payer.sql`, que
  redefine `public.record_agreement_payment` com a mesma assinatura e os mesmos
  privilégios. Nos acordos do mural com `payment_due_date` nulo:
  - qualquer parte informa o pagamento, uma vez (a outra recebe "O pagamento já foi
    informado pela outra parte");
  - só a parte que não informou confirma o recebimento;
  - qualquer parte relata atraso da fonte pagadora.
  Acordos com data-limite não mudam.
- App: `/acordos/[id]/pagamento` mostra "Quem repassou o plantão" ou "Quem assumiu o
  plantão" nos acordos sem data-limite, com aviso de que o registro não define quem
  paga, e oferece as ações conforme a regra acima. Tela de desenvolvimento
  `/dev/telas/pagamento-anterior` para o caso.
- Vercel: o Preview `repassafe-staging-6zaiglj2h` (commit `9504ddf`) foi promovido e
  gerou o deploy de produção `repassafe-staging-45s9zpkms`
  (`dpl_BdnBU5uTQq42DRQBtZdUw23HXX88`), que serve `www.repassafe.com.br`.
  Retorno disponível: `dpl_2pwUN5zaB8yB4Uv6GWbczHXA5anA` (commit `53ce5f4`, PR #64).

## Ordem

Migration antes da promoção. Com o app anterior, o titular de um acordo antigo seguia
vendo "Quem repassa e paga" e só ele via o formulário; o banco já aceitava a regra
nova.

## Antes

- CI do PR #66 verde (validate, e2e, database).
- Supabase local descartável, migrations do zero: `supabase test db` com 22 arquivos e
  608 testes, incluindo seis novos em `mvp_acceptance_flow.sql`; `db lint` sem erros;
  `db advisors` de segurança sem aviso novo.
- Vitest com 346 testes em 53 arquivos, incluindo
  `tests/payment-tracking-legacy.test.tsx`; formato, tipos, lint, auditoria estática,
  escopo e `next build`.
- Backup lógico do banco publicado em
  `C:\Users\Alexandre Oliveira\RepassafeSecureBackups\repassafe-staging-20261203T131605Z`
  (`schema.sql`, `data.sql`, `roles.sql` e `manifest.json` com SHA-256).

## Depois

- `db push --dry-run`: banco em dia; a função publicada contém as duas mensagens novas.
- Site: `/api/health`, `/`, `/entrar`, `/cadastro` e `/termos` com 200; `/painel`
  redireciona para `/entrar`; `/acordos/<id>/pagamento` sem sessão redireciona para
  `/entrar?proximo=...`; `/dev/telas/...` responde 404 em produção.

## Não verificado

- A tela com sessão num acordo antigo real. Não foi aberta no navegador: o `next dev`
  já em execução nesta máquina aponta para a versão anterior do Next e responde 500,
  e encerrá-lo ficou com o responsável.

## Retorno

Promover de volta `dpl_2pwUN5zaB8yB4Uv6GWbczHXA5anA` e restaurar a definição anterior
de `record_agreement_payment` (no `schema.sql` do backup acima, ou em
`20261030144738_tester_feedback.sql`). Eventos de pagamento gravados com a regra nova
continuam válidos e imutáveis.
