# Publicação: pedido de grupo institucional pelo coordenador

Data: 03/12/2026, noite (horário de Fortaleza).
Origem: sexta funcionalidade nova da análise de saúde de 02/12/2026 (item 9,
"pedido de grupo pelo coordenador"). Produto em
`docs/product/institutional-group-requests.md`.

## O que foi publicado

- Commit `7f2df00` da `main` (PR #84).
- Supabase `gfcbnfzyucggdwjtybnm`: `20261203190000_institutional_group_requests.sql`.
  - Tabela `private.group_requests`.
  - Funções para quem pede: `group_request_context`, `group_request_submit` e
    `group_request_cancel`.
  - Funções só para o servidor: `group_request_queue`, `group_request_approve` e
    `group_request_reject`.
  - Gatilho que cancela pedidos em análise quando a conta é encerrada.
  - `privacy_export` com `pedidos_de_grupo`.
  - Modelo `group_request_reviewed` na fila de e-mails críticos.
- App:
  - `/grupos/pedir`.
  - Seção "Pedidos de grupo institucional" em `/grupos`.
  - "Pedir inclusão de médicos" para aprovadores no detalhe do grupo institucional.
  - Fila "Pedidos de grupo institucional" em `/admin/instituicoes`.
  - Mensagens das regras do banco nas decisões administrativas.
  - Notificações `group_request.approved` e `group_request.rejected`.
  - Prévias `/dev/telas/grupo-pedir`, `grupo-pedir-sem-cadastro`, `grupos-pedidos` e
    `grupo-institucional-aprovador`.
- Vercel:
  - Promovido: o Preview `repassafe-staging-ds58fhwrx`
    (`dpl_9W5PdaYtvhAYtgBoBPkoQovDoFBN`, commit `7f2df00`).
  - Produção resultante: `repassafe-staging-nkketcw42`
    (`dpl_5JekePxePSCdHWToc6X1PTPn9RD2`), que serve `www.repassafe.com.br`.
  - Retorno disponível: `dpl_3WCqQJMypzfhwYW75MNSJN5wWL5o` (commit `952dbd2`,
    PR #82).

## Antes

- CI do GitHub:
  - O Actions estava com incidente aberto (atraso para iniciar execuções), e o PR
    ficou cerca de 15 minutos sem execução.
  - Para redisparar, o PR foi fechado e reaberto, e o ramo recebeu um commit vazio
    (`0e52c07`).
  - A execução do PR terminou verde (validate, e2e, database) antes da mescla. A da
    `main` depois da mescla também.
- Supabase local descartável, migrations do zero:
  - `supabase test db` com 27 arquivos e 806 testes, incluindo
    `institutional_group_requests.sql` (71).
  - `db lint` e `db advisors --type security` sem achados.
  - `test:postgrest` com 8 testes.
- Integração local com supabase-js pelo PostgREST:
  - pedido enviado;
  - leitura direta da tabela, fila e aprovação recusadas ao cliente;
  - aprovação pelo servidor;
  - grupo visível ao coordenador com papel de aprovador;
  - notificação `group_request.approved` criada e e-mail `group_request_reviewed`
    na fila.
- Vitest com 460 testes. Também passaram formato, tipos, lint, escopo, auditoria
  estática, prontidão operacional, `next build` e `check:csp`.
- Prévias num build de produção local a 375 px e 1009 px:
  - sem rolagem horizontal;
  - alvos de toque com 44 px ou mais;
  - cartões com raio 20;
  - correção da cidade repetida no pedido aprovado.
- Backup lógico do banco publicado:
  - Pasta:
    `C:\Users\Alexandre Oliveira\RepassafeSecureBackups\repassafe-staging-20261204T021737Z`.
  - Conteúdo: esquema, dados e papéis, com manifesto SHA-256.
  - `migration list --linked` conferido antes: banco em `20261203180100`, sem
    migrations de outras sessões.

## Depois

- `migration list --linked`: `20261203190000` aplicada.
- Consulta só de leitura no banco publicado:
  - o cliente executa `group_request_submit`;
  - o cliente não executa `group_request_approve` nem lê `private.group_requests`;
  - quem não entrou na conta não executa `group_request_submit`;
  - o servidor executa `group_request_approve`;
  - a fila de e-mails reconhece o modelo novo;
  - nenhum pedido existe ainda.
- Site:
  - `/api/health`, `/`, `/entrar` e `/suporte` respondem 200.
  - `/grupos`, `/grupos/pedir` e `/perfil/dados` sem sessão redirecionam para
    `/entrar`.
  - `/admin/instituicoes` sem sessão vai para `/mfa`.
  - `/dev/telas/grupo-pedir` responde 404 em produção.
  - `/grupos/pedir` tem CSP com nonce.

## Não verificado

- Enviar, cancelar e acompanhar um pedido com sessão real no ambiente publicado.
- Aprovar ou recusar pela tela da administração publicada. A fila foi testada por
  testes de tela e pela integração local, não no navegador com MFA.
- Envio do e-mail `group_request_reviewed` pelo provedor.

## Retorno

Promover de volta `dpl_3WCqQJMypzfhwYW75MNSJN5wWL5o`.

A migration é aditiva, e o app anterior não usa as funções novas. Para desfazer no
banco, uma migration nova deve:

- remover as funções, o gatilho e a tabela;
- voltar `private.privacy_export`, `private.queue_critical_notification_email` e a
  restrição de modelos ao texto do `schema.sql` do backup acima.

## Pendente

- Nova versão da Política de privacidade, cobrindo:
  - a função declarada e o contato institucional do pedido de grupo;
  - a página "Seus dados" e a regra do encerramento.

  Os textos de 03/12/2026 continuam corretos e as versões são datadas.
- Entrada de médicos em grupo institucional por convite do aprovador, se o volume de
  pedidos de inclusão pelo suporte crescer.
