# Agenda de plantões e repasses

Status: etapas 1 e 2 publicadas em 16/11/2026; etapa 3 implementada e
validada localmente (ver “Etapa 3 entregue”).
Atualizado em: 16/11/2026.
Origem: decisões do responsável pelo produto nesta conversa.

## Objetivo

Dar ao médico um espaço próprio para controlar a sua agenda de plantões e o
que tem a receber ou a pagar por eles. A principal dor relatada no produto é
não receber o pagamento. Ela se agrava nos prazos longos, comuns quando
hospitais e cooperativas pagam 30, 60 ou 90 dias depois do plantão: o valor
sai do radar e ninguém cobra. A agenda reúne datas, valores, prazos e
responsáveis pelo pagamento, e lembra o médico de cobrar.

A agenda é pessoal. Ela não substitui o registro bilateral do acordo, não cria
compromisso com terceiros e não intermedeia pagamentos.

## Decisões confirmadas

### Origem dos itens

- **Registros do app, automáticos e só leitura.** Entram sozinhos os repasses
  confirmados a partir de ofertas do mural e os acordos registrados
  confirmados em que o usuário é parte. Papel, valor, data-limite e situação
  do pagamento vêm do acompanhamento já existente. Abrem as telas atuais do
  repasse ou do acordo. Não exibem ações de edição.
- **Anotações pessoais.** O usuário cadastra os demais plantões. Elas são
  visíveis apenas para ele, sem aceite de outra parte e sem valor de acordo.

### Tipos de anotação pessoal

| Tipo | Quem paga | Lembrete |
| --- | --- | --- |
| Meu plantão | Instituição, cooperativa ou empresa informada pelo usuário | Cobrança |
| Assumi de um colega | O colega informado | Cobrança |
| Repassei a um colega | O próprio usuário | Pagamento a fazer |

Nos dois tipos com colega, a agenda sugere “Registrar acordo” e explica que a
anotação pessoal não tem o aceite da outra parte. A sugestão não bloqueia o
cadastro.

### Dados da anotação

- Data, início e término (o término pode cair no dia seguinte).
- Instituição e local; setor opcional.
- Valor previsto.
- Data-limite de pagamento, com atalhos “30”, “60” e “90 dias após o plantão”
  que preenchem a data. O prazo é sempre gravado como data.
- Forma de pagamento, opcional.
- Nome do responsável pelo pagamento (“Quem recebe” no tipo “Repassei”).
  Texto curto, sem CPF, telefone ou e-mail.
- Observações, com o aviso fixo de não incluir dados de pacientes.

Valor e data-limite são opcionais para o plantão aparecer na agenda. O
lembrete de cobrança só fica disponível quando os dois estão preenchidos.

### Várias datas de uma vez

Para plantões fixos, o usuário marca várias datas num calendário. Cada data
vira uma anotação independente, com pagamento e lembrete próprios. Não existe
série: editar ou excluir uma anotação não altera as outras.

### Recebimento

Ao marcar “Recebido”, o usuário confirma ou corrige a data e o valor recebidos,
pré-preenchidos com o previsto. A agenda mostra a diferença em relação ao
previsto (retenções, glosas, descontos da cooperativa). No tipo “Repassei”, a
ação é “Paguei”, com os mesmos campos.

Nos registros do app, a situação continua sendo a do acompanhamento existente:
“Recebimento confirmado” depende do beneficiário, conforme
[external-agreement-registration.md](external-agreement-registration.md). A
agenda não oferece atalho que contorne essa regra.

### Lembrete

- **Canais:** central de notificações do app e arquivo `.ics` por plantão.
  Sem e-mail, push, SMS ou WhatsApp automático nesta versão.
- **Configuração:** ao informar a data-limite, o app sugere aviso no dia do
  vencimento e repetição semanal até marcar “Recebido” ou “Paguei”. O usuário
  muda a antecedência (no dia, 1, 3 ou 7 dias antes), o intervalo (semanal,
  quinzenal ou sem repetição) ou desliga.
- **Abrangência:** vale para anotações pessoais e para registros do app em que
  o usuário recebe ou paga. Nos registros do app, a configuração é pessoal e
  não altera o acordo.
- **Cobrança:** o lembrete chega só ao usuário. A tela oferece “Cobrar pelo
  WhatsApp”, que abre o WhatsApp do próprio usuário com uma mensagem editável.
  O app não envia nada automaticamente e não guarda telefone do pagador.

Mensagem sugerida, com dados ilustrativos:

> Olá, tudo bem? Passando para lembrar do pagamento do plantão de 12/10
> (Hospital X), no valor de R$ 1.500,00, com vencimento em 11/12. Pode me
> informar a previsão? Obrigado.

### Agenda do celular (.ics)

Botão “Adicionar à agenda do celular” em cada plantão baixa um arquivo `.ics`
com o evento do plantão e, se houver data-limite, um evento no vencimento com
alarme. O arquivo não se atualiza depois: se o pagamento chegar, o aviso do
celular continua, e a tela diz isso antes do download. Valor e nome do
responsável ficam fora por padrão; uma opção desligada permite incluí-los.

### Agenda sincronizada (link de calendário)

Entregue em 03/12/2026. Em `/agenda/sincronizar` (atalho "Sincronizar com o
calendário do celular" na agenda), a pessoa gera um link `webcal` que o Google
Agenda, o calendário do iPhone ou o Outlook assinam e atualizam sozinhos.

- **Conteúdo:** plantões de 30 dias atrás a 400 dias à frente: anotações (as
  repassadas pela agenda aparecem como repassadas), repasses do mural e acordos
  registrados confirmados de que a pessoa é parte, sem os cancelados e sem repetir
  o registro que já aparece dentro de uma anotação. Cada evento tem setor, local,
  horário, o papel (plantão, assumido, repassado) e o link de volta ao app.
  Repassado não ocupa a agenda (`TRANSP:TRANSPARENT`).
- **Fora do link:** valores, nomes de colegas, observações e pagamentos.
- **Segurança:** código aleatório de 256 bits no endereço; o banco guarda só o
  SHA-256 (`private.agenda_feeds`) e a última leitura. O endereço aparece uma vez,
  ao gerar. Gerar de novo desativa o anterior; "Desativar link" apaga. Código
  errado responde 404 e conta num limite por IP. A leitura sem sessão passa por
  `public.agenda_feed_events`, só para o `service_role`, porque o servidor não lê
  `agenda_entries` diretamente.
- **Rota:** `/api/agenda-feed/<código>.ics`, sem cache, com `REFRESH-INTERVAL` de
  2 horas (cada calendário decide quando busca; o Google pode levar até um dia).
- **Documentos legais:** versão 2026-12-03 dos Termos e da Política descreve o link.

### Relatório anual de pagamentos

Entregue em 03/12/2026. Em `/agenda/relatorio?ano=AAAA` (atalho "Relatório anual
de pagamentos" na agenda): totais do ano e de cada mês (recebido, a receber,
vencido sem confirmação, a pagar e pago), pelo mês da data-limite, com a mesma
regra do resumo do mês. Plantões sem data-limite e cancelados ficam fora;
pagamentos sem valor são contados à parte.

- **Planilha:** `/agenda/relatorio/csv?ano=AAAA`, uma linha por pagamento (mês,
  data-limite, data do plantão, plantão, origem, sentido, valor previsto, situação,
  valor recebido ou pago e quem paga ou recebe, como a pessoa anotou). Separador
  ponto e vírgula, vírgula decimal, UTF-8 com BOM e células que começam com `=`, `+`,
  `-` ou `@` protegidas contra fórmula. Se a agenda não carregar inteira, a planilha
  não sai (503), para não passar por completa.
- **Limites:** de 2020 ao ano seguinte. O texto da tela diz que o Repassafe não
  calcula impostos e não intermedeia pagamentos.
- **Dados:** só a própria pessoa baixa, com a sessão dela; nada sai para terceiros.

### Repassar a partir da agenda

Em “Meu plantão” futuro, o botão “Repassar este plantão” abre “Publicar
plantão” ou “Registrar acordo” com data, horário, local e setor preenchidos.
Valor e condições de pagamento do repasse são definidos no fluxo de repasse.

Regra confirmada em 16/11/2026 (“Unificar”): o plantão próprio repassado
continua na agenda como valor a receber da instituição, porque no modelo do
Repassafe quem repassa segue como pagador do colega. A anotação fica ligada ao
repasse criado a partir dela; confirmado o repasse, a agenda mostra que a
escala passou ao colega e acrescenta o valor a pagar do repasse, sem duplicar
o plantão.

### Navegação e resumo

- Nova aba “Agenda” na barra inferior, entre “Repasses” e “Perfil”.
  Aprovadores sem atuação médica não a veem.
- Resumo do mês: a receber, recebido, a pagar e vencido, separando acordos
  do app e anotações pessoais. É descritivo e exibe a frase fixa de não
  intermediação de pagamentos.

## Padrões assumidos, a validar

- **Acesso:** contas com atuação médica e identificação preenchida, mesmo com
  análise cadastral pendente, porque as anotações são privadas e não criam
  compromisso com terceiros. Usar a agenda não concede habilitação, vínculo ou
  autorização institucional.
- **Privacidade:** anotações visíveis só para o autor, inclusive perante
  aprovadores e administração na interface. Métricas do piloto, se houver,
  apenas agregadas e sem conteúdo.
- **Edição:** anotações pessoais podem ser editadas e excluídas pelo autor,
  com confirmação na exclusão. A imutabilidade vale para acordos registrados,
  que seguem sem ações de edição.
- **Conflito de horário:** aviso, sem bloqueio, quando plantões da agenda se
  sobrepõem.
- **Fuso e vencimento:** `America/Fortaleza`; o vencimento ocorre na virada
  para o dia seguinte, como no acordo registrado.
- **Texto da notificação:** sem valor e sem nome do responsável, por exemplo
  “Pagamento a receber vence hoje · Plantão de 12/10”. Os detalhes ficam na
  tela.

## Telas

Todas são derivadas do design system v2.1, sem referência desenhada em
`design/screens/`, e devem ser listadas como tal ao final da entrega.

- **Agenda (raiz):** top bar raiz, título “Agenda”, navegação entre meses,
  grade mensal com marcador e contagem por dia (com rótulo acessível), resumo
  do mês e lista agrupada por dia. Filtros: todos, plantões, pagamentos. FAB
  “Adicionar plantão”.
- **Adicionar plantão:** tipo, datas (uma ou várias), horários, local, setor,
  valor, data-limite com atalhos, forma de pagamento, responsável,
  observações com aviso e bloco de lembrete. Revisão antes de salvar quando
  houver várias datas.
- **Detalhe da anotação:** dados, situação do pagamento e ações: marcar como
  recebido ou pago, cobrar pelo WhatsApp, adicionar à agenda do celular,
  repassar, editar e excluir.
- **Registros do app:** abrem as telas atuais de repasse e de acordo.

Pontos de desenho: anotação pessoal e acordo registrado precisam ser
distinguíveis por texto e não só por cor (chip “Anotação pessoal” ante
“Repasse confirmado” e “Acordo registrado”). A aba “Plantões” já usa o ícone
`calendar`; a aba “Agenda” precisa de ícone distinto da biblioteca Lucide.
A barra com cinco abas deve ser verificada em 360 px. A inclusão da aba
altera `design/DESIGN.md` §5 e o mapa de navegação de `design/SCREENS.md`.

## Critérios de aceite

1. Sem nenhum cadastro, o usuário vê os repasses confirmados e os acordos
   registrados confirmados em que é parte, com papel, valor, data-limite e
   situação do pagamento iguais aos das telas de origem, e sem ações de edição.
2. Outro usuário, aprovador do grupo ou sessão anônima não lê, altera nem
   exclui anotação pessoal alheia. Testes de banco cobrem cada papel.
3. Cadastro e edição validam no servidor, com erro associado a cada campo:
   término posterior ao início, valor positivo, data-limite válida e limites
   de tamanho dos textos.
4. Várias datas geram o mesmo número de anotações independentes, de forma
   atômica e idempotente; excluir uma não afeta as outras. Há limite por envio.
5. Com valor e data-limite, o lembrete sugerido é o do dia do vencimento com
   repetição semanal. A rotina gera no máximo uma notificação por item por
   dia e para ao marcar recebido ou pago, ao desligar ou ao excluir. A
   fronteira do dia em `America/Fortaleza` é testada.
6. As notificações da agenda não entram na fila de e-mails críticos.
7. “Cobrar pelo WhatsApp” abre o compositor do usuário com o texto editável.
   Nada é enviado pelo Repassafe e nenhum telefone é armazenado.
8. O `.ics` é válido segundo a RFC 5545, tem o evento do plantão e, se houver
   prazo, o evento do vencimento com alarme. Valor e nome ficam fora salvo
   opção explícita. A tela informa que o arquivo não se atualiza.
9. Marcar recebido ou pago registra data e valor; a diferença em relação ao
   previsto aparece na anotação e no resumo.
10. Os totais do resumo do mês coincidem com a soma dos itens listados no mês
    e separam acordos do app de anotações pessoais.
11. “Repassar este plantão” preenche data, horário, local e setor no fluxo
    escolhido, só aparece em “Meu plantão” futuro e não altera a validação
    desses fluxos.
12. A aba aparece para quem tem atuação médica e não aparece para aprovadores
    sem atuação. Teclado, foco visível, alvos de 44 px, contraste AA, estados
    vazio, carregando e erro, e composição em 360, 390 e 1440 px são
    verificados em navegador.
13. Observações e nome do responsável exibem o aviso de dados de pacientes.

## Fora desta versão

E-mail, push, SMS e WhatsApp automático; assinatura `.ics` que se atualiza ou
sincronização com Google e Apple; importação de escala do hospital; séries
editáveis em bloco; vários pagamentos parciais por plantão; anexos e
comprovantes em anotações pessoais; compartilhar a agenda ou exibi-la à
coordenação; uso de anotações como evidência de acordo.

## Entrega proposta

1. **Agenda e anotações.** Tabela própria com acesso restrito ao autor,
   leitura unificada dos registros do app, telas de agenda, cadastro,
   detalhe, edição e exclusão, várias datas, resumo do mês e nova aba.
2. **Pagamento e lembretes.** Recebido e pago com valor, configuração de
   lembrete, rotina agendada no banco gerando notificações internas, lembretes
   em registros do app e “Cobrar pelo WhatsApp”.
3. **Celular e repasse.** Arquivo `.ics` por plantão e “Repassar este
   plantão” com dados preenchidos.

Cada etapa segue a skill Impeccable, a auditoria de design existente e a
validação funcional por testes de banco, unitários e de navegador.

## Etapa 1 entregue

Inclui o que a etapa 1 previa e antecipa “Recebido” e “Paguei” da etapa 2,
porque o resumo do mês e o estado “Vencido” não teriam saída sem eles.
Lembretes, “Cobrar pelo WhatsApp”, `.ics` e “Repassar este plantão” seguem
nas etapas 2 e 3.

Decisões de implementação, a validar no piloto:

- **Prazo de pagamento:** “Sem prazo definido”, “Até uma data” ou “Dias após
  o plantão” (atalhos 30, 60 e 90). Com várias datas, “Dias após” gera a
  data-limite de cada plantão e “Até uma data” aplica a mesma data a todos.
  O prazo é sempre gravado como data, entre o dia do plantão e um ano depois.
- **Datas aceitas:** de dois anos atrás a um ano à frente, para registrar
  plantões já trabalhados que ainda aguardam pagamento. No máximo 31 datas
  por envio e 3.000 anotações por conta.
- **Horários:** término igual ou anterior ao início vai para o dia seguinte
  (plantão noturno ou de 24 horas); duração máxima de 48 horas.
- **Resumo do mês:** soma os pagamentos com vencimento no mês, em quatro
  linhas exclusivas: “Recebido”, “A receber”, “Vencido a receber” e
  “A pagar”. Pagamentos sem valor não entram nos totais e são contados à
  parte. “Ver por origem” separa repasses do app e anotações pessoais.
- **Registros do app:** repasses do mural entram como “Repasse confirmado” e
  acordos registrados confirmados como “Acordo registrado”, com o papel do
  usuário (“Você repassou” ou “Você assumiu”). Repasse cancelado depois da
  confirmação aparece como “Repasse cancelado” e sai dos pagamentos.
  Pagamentos do app abrem o acompanhamento existente.
- **Acesso:** médicos com análise pendente, aprovada ou em correção. Contas
  rejeitadas ou suspensas e aprovadores sem atuação médica não usam a agenda.
  O painel oferece a agenda a quem ainda não vê a barra de abas.
- **Privacidade:** somente o autor lê as anotações; aprovadores,
  administração e `service_role` não têm grant nem política. Os comandos da
  agenda não criam notificação nem evento de auditoria com conteúdo.

Validação: 43 asserções pgTAP em `supabase/tests/personal_agenda.sql`
(banco descartável), testes unitários de regras e telas, e prévias em
`/dev/telas/agenda*` verificadas em 360, 375 e 1440 px com teclado.

Fluxo autenticado em 15/11/2026, no banco local com as migrations em dia e
contas sintéticas: médica com análise pendente entra pelo painel, vê um acordo
registrado confirmado (plantão e “A receber”), cadastra duas datas com prazo
de 60 dias, edita uma delas para um prazo vencido, marca recebimento com valor
menor, desfaz, recebe erro por campo vindo do servidor e exclui a outra
anotação. O colega da mesma conta de acordo vê o pagamento como “A pagar” e
recebe 404 ao abrir a anotação dela. O aprovador sem atuação médica é levado
ao painel. Não verificado: leitores de tela, zoom de 200% e um repasse do
mural no fluxo autenticado (coberto apenas pelos testes de regra).

## Etapa 2 entregue

Decisões confirmadas para esta etapa:

- **Registros do app com lembrete ligado por padrão.** Todo repasse do mural e
  acordo registrado confirmado com data-limite recebe o lembrete sugerido (no
  vencimento e depois semanal), para quem recebe e para quem paga. Cada parte
  pode ajustar ou desligar; a preferência é pessoal e não altera o acordo.
- **Repetição por até 6 meses** após o vencimento (182 dias), ou até marcar
  recebido ou pago.
- **Configuração dos registros do app na própria agenda.** O pagamento de um
  repasse do app abre `/agenda/pagamento/repasse/{id}` ou
  `/agenda/pagamento/acordo/{id}`, com situação, lembrete, cobrança e o caminho
  para confirmar ou informar no acordo. As telas de repasse e de acordo não
  mudaram.
- **Horário:** uma vez por dia, às 8h de Fortaleza (rotina `pg_cron` às 11h UTC).

Como funciona:

- Opções: primeiro aviso no dia do vencimento ou 1, 3 ou 7 dias antes;
  depois do vencimento, repetir toda semana, a cada 15 dias ou não repetir.
- A rotina envia só o aviso mais recente previsto até o dia e registra o envio
  por item e data. Rodar de novo, ou depois de uma pausa, não duplica avisos
  nem dispara os atrasados de uma vez.
- Os avisos param ao marcar recebido ou pago, ao desligar o lembrete, ao
  excluir a anotação, com repasse cancelado ou conta fora da agenda. Nos
  registros do app, quem paga deixa de ser lembrado ao informar o pagamento;
  quem recebe passa a ver “Pagamento informado: confirme se recebeu”.
- Texto do aviso sem valor, nomes ou local: “Pagamento a receber vence em 3
  dias · Plantão de 12/10. Confira na agenda.” Os avisos ficam só na central
  (evento `agenda.payment_reminder`), fora da fila de e-mails críticos.
- “Cobrar pelo WhatsApp” aparece para quem recebe, com pagamento em aberto.
  Abre `wa.me` sem destinatário, com a mensagem pronta e editável, sem
  nomes; o tempo verbal muda depois do vencimento (“que venceu em …”).
  Nenhum telefone é armazenado e nada é enviado pelo Repassafe.

Validação: 43 asserções pgTAP em `supabase/tests/agenda_reminders.sql`
(datas previstas, repetição e limite de 6 meses, idempotência, quem paga após
informar, repasse cancelado, conta suspensa, preferência pessoal e acesso de
terceiros, ausência de e-mail), além das suítes da etapa 1, de RLS e de acordos
registrados. Testes unitários do cálculo do próximo aviso, da mensagem e das
telas. No banco local, a rotina ficou agendada; o aviso apareceu na central com
“Abrir na agenda”; a preferência de um acordo foi salva só para quem a
alterou; desligar o lembrete pela edição foi refletido no detalhe.

## Etapa 3 entregue

Decisões confirmadas para esta etapa:

- **Plantão repassado unificado.** A anotação “Meu plantão” guarda a oferta
  publicada ou o acordo registrado criado a partir dela
  (`agenda_entries.handover_offer_id` ou `handover_agreement_id`, gravados
  pela função `agenda_link_handover`, que só aceita oferta do próprio autor ou
  acordo em que ele repassa). Confirmado o repasse, o mês mostra um único
  plantão, “Repassado a um colega”, com dois pagamentos: o valor da
  instituição, na anotação, e o valor a pagar ao colega, no registro do app.
  O plantão repassado não conta como sobreposição de horário.
- **`.ics` nas anotações e nos registros do app.** O bloco “Adicionar à agenda
  do celular” aparece no detalhe da anotação e na tela de pagamento da agenda
  dos repasses e acordos (menos nos cancelados).

Como funciona:

- **Repassar este plantão:** só em “Meu plantão” futuro e sem repasse aberto.
  “Publicar plantão” (para quem pode publicar) abre o fluxo com data,
  horários e setor preenchidos e o grupo da mesma instituição, quando o nome
  coincide; “Registrar acordo” chega com o papel “Repassar o plantão e
  pagar”, local, setor, início e término. Valor, condições, colega e grupo
  são definidos no próprio fluxo, cuja validação não mudou. O vínculo é
  gravado depois que a publicação ou o convite é criado; se falhar, o repasse
  continua e o usuário pode repassar de novo pela agenda.
- **Situação na anotação:** oferta aberta ou convite aguardando aparece como
  “Repasse em andamento”, com “Acompanhar repasse”. Oferta cancelada ou
  expirada, acordo recusado ou repasse cancelado devolvem a opção de repassar.
- **Agenda do celular:** o arquivo segue a RFC 5545: plantão em UTC e, com
  pagamento em aberto, evento de dia inteiro no vencimento com alarme às 8h
  (mais um no dia do primeiro aviso, quando o lembrete avisa antes). Leva
  local, setor e horários; valor e nome de quem paga ou recebe só com a opção
  marcada; observações nunca. Plantão repassado entra como livre na agenda.
  Identificadores estáveis permitem reimportar sem duplicar em agendas que os
  respeitam. A tela avisa que o arquivo não se atualiza e que, se a agenda
  do aparelho sincroniza com Google ou Apple, o evento fica também lá.
- **Documentos legais:** sem nova versão. O arquivo fica com o próprio
  usuário e o repasse usa fluxos e registros já previstos, sem novo
  destinatário nem finalidade; as telas informam os pontos no momento do uso
  e as minutas registram o texto para a próxima revisão.

Validação: 18 asserções pgTAP em `supabase/tests/agenda_handover.sql`
(vínculo só pelo autor, oferta alheia, acordo em que o autor assume, colega
sem leitura da anotação, edição preserva o vínculo, exclusão não altera o
acordo) e testes unitários do arquivo `.ics` (estrutura, escape, dobra em 75
octetos, alarmes, dados opcionais), da unificação no mês, do preenchimento e
das telas, em `tests/agenda-handover.test.tsx`.

## Pendências fora do código

- Revisão jurídica das minutas, inclusive o texto da agenda do celular e do
  repasse a partir da agenda para a próxima versão dos documentos.
- Decidir se o uso da agenda entra nas métricas agregadas do piloto.
