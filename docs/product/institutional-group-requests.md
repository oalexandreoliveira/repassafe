# Pedido de grupo institucional

Data: 2026-12-03 · Item 9 da análise de saúde do projeto ("pedido de grupo pelo
coordenador").

## Objetivo

Até aqui só a administração criava grupos institucionais, a partir de contato
fora do app. Isso trava a expansão além do piloto. Agora quem coordena uma escala
pede o grupo no app, e a administração confere a função com a instituição antes
de aprovar.

A independência entre identidade, habilitação profissional, autorização
institucional e concessão administrativa (`registration-full-spec-review.md`)
continua valendo: o pedido sozinho não concede nada. A autorização institucional
continua sendo um vínculo de grupo registrado pela administração.

## Quem pode pedir

- Médico com cadastro aprovado e verificação vigente.
- Aprovador sem atuação médica (cadastro "Não, preciso de autorização
  institucional") com cadastro aprovado.
- Até 3 pedidos em análise por pessoa e 10 pedidos em 30 dias. O mesmo grupo na
  mesma instituição não pode ser pedido duas vezes enquanto está em análise.

## O pedido (`/grupos/pedir`)

| Campo | Regra |
| --- | --- |
| Instituição | 3 a 120 caracteres |
| Cidade e UF | Cidade com 2 a 80 caracteres; UF da lista |
| Setor ou escala | 3 a 80 caracteres; vira o nome do grupo |
| Sua função na instituição | 3 a 120 caracteres |
| Contato da instituição para confirmação | 5 a 160 caracteres; telefone ou e-mail institucional, nunca pessoal |
| Os repasses precisam da sua aprovação? | Sim ou não; a equipe pode ajustar |
| Observações | Opcional, até 500 caracteres, com o aviso fixo de não informar dados de pacientes |
| Declaração | Obrigatória: coordena a escala ou tem autorização da instituição, e a equipe pode confirmar |

Erros aparecem por campo e o formulário mantém o que foi digitado. Depois do
envio, a pessoa volta para Meus grupos com a confirmação. A lista "Pedidos de
grupo institucional" mostra cada pedido com a situação ("Em análise", "Grupo
criado", "Não aprovado" ou "Cancelado"). Cada situação traz a ação seguinte:
cancelar o pedido, abrir o grupo ou ler o motivo da recusa.

## Decisão (`/admin/instituicoes`)

A fila "Pedidos de grupo institucional" fica no topo da tela de instituições e
grupos. Ela mostra quem pediu (nome, CRM ou "Aprovador sem atuação médica",
e-mail e situação do cadastro), a função declarada, o contato da instituição e as
observações. Os pedidos decididos nos últimos 30 dias ficam listados abaixo.

- **Aprovar:** a equipe escolhe uma instituição ativa ou cria uma nova com o nome
  conferido. A fila sugere a instituição de mesmo nome, quando existe. A equipe
  pode ajustar o nome do grupo e a regra de aprovação. O banco cria o grupo, o
  vínculo de aprovador de quem pediu e a auditoria de cada etapa, e avisa a
  pessoa no app e por e-mail (modelo `group_request_reviewed`, sem detalhes no
  corpo). Repetir a aprovação não cria nada de novo.
- **Recusar:** exige um motivo de 10 a 500 caracteres. A pessoa lê o motivo em
  Meus grupos e recebe o mesmo aviso por e-mail.
- O banco recusa a decisão de quem decidiria o próprio pedido e a de um pedido
  que já não está em análise. Também recusa quando quem pediu não tem mais
  cadastro aprovado e vigente, e um segundo grupo ativo com o mesmo nome na
  mesma instituição. A equipe vê a regra que recusou a decisão, não uma mensagem
  genérica.

## Depois da aprovação

Quem pediu passa a ser aprovador do grupo e acompanha os repasses em
`/cobertura`. Os médicos da escala ainda são vinculados pela administração: o
detalhe do grupo mostra ao aprovador o botão "Pedir inclusão de médicos", que
leva ao suporte. Lá ele informa o nome e o CRM de cada um.

## Privacidade

- O pedido fica em `private.group_requests`, sem leitura direta pelo cliente nem
  pelo servidor. O acesso é por funções: `group_request_context`,
  `group_request_submit` e `group_request_cancel` para quem pede;
  `group_request_queue`, `group_request_approve` e `group_request_reject` só
  para o servidor.
- A cópia dos dados do titular (`/perfil/dados`) inclui os pedidos, sem a
  identificação de quem decidiu.
- O encerramento da conta cancela os pedidos em análise.
- **Pendente:** a próxima versão da Política de privacidade deve citar a função
  declarada e o contato institucional do pedido de grupo, junto com a página
  "Seus dados" (`privacy-self-service.md`). As versões são datadas e a de
  2026-12-03 já foi publicada.

## Implementação

- Banco: `supabase/migrations/20261203190000_institutional_group_requests.sql`;
  testes em `supabase/tests/institutional_group_requests.sql`.
- App: `src/features/groups/requests.ts`, `src/app/grupos/pedir/`,
  `src/components/screens/group-request.tsx`, a seção em
  `src/components/screens/groups.tsx`, `src/components/admin-group-requests.tsx`
  e `src/app/admin/group-request-actions.ts`. Testes em
  `tests/institutional-group-requests.test.tsx`.
- Prévias em `/dev/telas`: `grupo-pedir`, `grupo-pedir-sem-cadastro`,
  `grupos-pedidos` e `grupo-institucional-aprovador`.

## Fora do escopo

- Entrada de médicos em grupo institucional por convite do aprovador, com
  confirmação. Hoje os vínculos continuam com a administração.
- Edição do pedido depois de enviado: a pessoa cancela e envia de novo.
