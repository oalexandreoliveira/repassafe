# Painel de cobertura dos grupos

Entregue em 03/12/2026, a partir da análise de saúde de 02/12/2026.

## Problema

Quem aprova repasses de um grupo só via as decisões pendentes misturadas na central
de repasses e nas notificações. Não havia um lugar para responder, de uma vez: o que
espera a minha decisão, o que está sem substituto e quanto já está coberto.

## Quem vê

Em `/cobertura`, só quem tem vínculo ativo de aprovação (`approver`) em algum grupo.
Sem esse vínculo, a página volta para o painel. Atalhos:

- Painel inicial, seção de aprovação: "Ver cobertura dos meus grupos".
- Mural de plantões: "Ver cobertura dos grupos que aprovo" (só para aprovadores).

## O que mostra

| Seção                                     | Regra                                                                                                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aguardando sua decisão                    | Repasses do mural em aprovação institucional com plantão ainda não iniciado e acordos registrados em aprovação (mesmo depois do início), do mais próximo ao mais distante |
| Prazo de cada pedido                      | "Começa hoje às 19:00", "Começa amanhã às 07:00", "Começa em N dias" ou "Já começou", pelo horário de Fortaleza; destaque quando falta menos de 24 horas                  |
| Sem substituto nos próximos 14 dias       | Ofertas dos grupos abertas (normal, emergencial ou em seleção) com início nos próximos 14 dias                                                                            |
| Repasses confirmados nos próximos 14 dias | Contagem de repasses do mural confirmados e acordos registrados confirmados com início no período                                                                         |

Cada item leva ao detalhe que já existe (`/plantoes/<oferta>` ou
`/acordos/registrados/<acordo>`), onde a decisão é tomada. O painel não decide nada
sozinho e não mostra valores nem dados de pacientes.

Repasses do mural sem decisão até o início do plantão continuam se encerrando sem
confirmação, com aviso às partes e aos aprovadores. Acordos registrados não se
encerram no início do plantão e seguem na lista até a decisão.

## Implementação

- Leitura com a sessão da própria pessoa, sob as regras de acesso já existentes
  (aprovadores leem substituições, acordos e acordos registrados dos seus grupos);
  sem migração nem função nova no banco.
- `src/lib/coverage.ts` reúne as consultas; `src/features/coverage/model.ts` tem os
  textos de prazo e a regra de urgência; a tela é `src/components/screens/coverage.tsx`.
- Falha parcial de leitura mostra aviso de lista incompleta em vez de esconder a tela.
- Prévias: `/dev/telas/cobertura` e `/dev/telas/cobertura-vazia`.
- Testes: `tests/coverage.test.tsx`.
