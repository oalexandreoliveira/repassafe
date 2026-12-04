# Avisos de plantões por preferência

Entregue em 03/12/2026, a partir da análise de saúde de 02/12/2026.

## Problema

Cada oferta livre avisava todos os médicos aprovados com verificação vigente (e cada
oferta de grupo, todos os membros). Com mais gente no piloto, o aviso vira ruído e a
pessoa deixa de olhar a central.

## O que a pessoa escolhe

Em `/notificacoes/preferencias` (atalho "Escolher avisos de plantões" na central,
só para médicos):

| Preferência | Regra |
| --- | --- |
| Receber avisos de plantões novos | Desligado, não recebe nenhum aviso de oferta nova |
| Setores (até 10, separados por vírgula) | Avisa se o setor da oferta contém uma das palavras, sem diferenciar maiúsculas |
| Turno | Dia: início entre 6h e 17h59 em Fortaleza; noite: o restante |
| Dias da semana | Pelo dia de início do plantão em Fortaleza |
| Valor mínimo | Avisa se o valor da oferta é igual ou maior |
| Só emergenciais | Avisa só ofertas publicadas como emergenciais |

Sem nenhuma escolha (ou sem preferências salvas), recebe todos os avisos, como antes.
As escolhas se somam: a oferta precisa atender a todas as preenchidas.

## O que não muda

- O mural continua mostrando todas as ofertas elegíveis.
- Avisos de candidatura, seleção, aprovação, cancelamento e dos repasses de que a
  pessoa participa continuam chegando.
- Aprovadores que não atuam como médicos seguem sem aviso de oferta nova.

## Privacidade

As preferências ficam só com a pessoa e são apagadas no encerramento da conta. A
Política de privacidade 2026-12-04 as lista entre os dados tratados, com a
finalidade.

## Implementação

- `private.offer_alert_preferences` (só pela função da própria pessoa; nem o
  `service_role` lê), `private.offer_alert_matches(pessoa, oferta)` e
  `offer_alerts_save`/`offer_alerts_read` (lógica em `private`, invólucro em `public`).
- O aviso `offer.published` de `private.notify_core_workflow_event` passou a exigir
  `offer_alert_matches`.
- Migration `20261203170000_offer_alerts.sql`; testes em
  `supabase/tests/offer_alerts.sql` e `tests/offer-alerts.test.tsx`.

## A validar no piloto

- Se os médicos usam setores com nomes variados (por exemplo "UTI" e "Terapia
  intensiva"); se sim, sugerir sinônimos ou uma lista fechada de setores.
- Se faz falta um resumo diário em vez de aviso a cada oferta.
