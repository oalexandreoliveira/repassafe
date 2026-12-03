# Direitos do titular em autoatendimento

Entregue em 03/12/2026, a partir da análise de saúde de 02/12/2026.

## Problema

Os direitos de acesso, portabilidade e exclusão só apareciam no texto da política,
com pedido livre em `/suporte`. A equipe montava cada resposta à mão e não havia uma
regra escrita do que o encerramento apaga e do que fica como evidência.

## Onde fica

`/perfil/dados` ("Seus dados"), com atalho em "Meu perfil" e na página de suporte
(para quem entrou). Não exige cadastro aprovado: quem só começou o cadastro também
baixa os dados e pede o encerramento. Correção, esclarecimentos e outros pedidos
continuam em `/suporte`, categoria Privacidade.

## Baixar meus dados

- Arquivo JSON (`repassafe-meus-dados-AAAA-MM-DD.json`), gerado na hora por
  `private.privacy_export()`: conta, perfil, cadastro (rascunho, envios, decisões,
  consultas de CRM), aceites, vínculos, ofertas, candidaturas, repasses, acordos com
  o documento e os pagamentos informados, realização, avaliações feitas e recebidas,
  ocorrências, acordos registrados com o histórico, agenda, lembretes, link de
  calendário (só datas), avisos de plantões, notificações, e-mails enviados (sem o
  corpo), suporte, pedidos de encerramento, lista de espera e o registro das próprias
  ações.
- Fica de fora: senhas e códigos, registros de segurança, erros técnicos, cópias de
  segurança, a foto (só a referência) e, nas decisões e consultas, notas internas e
  quem analisou. Avaliações recebidas vão sem quem avaliou.
- Dados de outras pessoas só entram quando fazem parte de um registro de que a pessoa
  participa, como o acordo.
- `POST /perfil/dados/exportar`, só do próprio site, até 5 vezes por hora; cada
  cópia gera o evento de auditoria `privacy.data_exported`.

## Encerrar a conta

1. **Pendências.** O pedido só é aceito sem compromissos em aberto com outras
   pessoas: oferta publicada em aberto, candidatura em andamento, repasse aguardando
   confirmação ou confirmado e ainda não realizado, realização aguardando
   confirmação, ocorrência em análise, acordo registrado pendente ou ainda não
   realizado, gestão de grupo de colegas com outros participantes e acesso
   administrativo ativo. Cada pendência leva ao lugar onde se resolve.
2. **Pedido.** Com confirmação e motivo opcional (até 500 caracteres). Um pedido
   aberto por vez; dá para cancelar enquanto está em análise.
3. **Conclusão.** Em `/admin/suporte`, "Pedidos de encerramento de conta". O banco
   confere as pendências de novo e então:
   - apaga anotações e lembretes da agenda, link de calendário, avisos de plantões,
     rascunho do cadastro e foto;
   - encerra vínculos, desativa grupos de colegas em que a pessoa estava sozinha e
     revoga convites que ela criou;
   - marca o perfil como "Conta encerrada" (`closed`);
   - bloqueia o login (bloqueio no provedor de autenticação) e envia a confirmação
     por e-mail (modelo `account_closed`, com link para o suporte).
4. **Preservado como evidência.** Ofertas, candidaturas, repasses, acordos,
   pagamentos informados, avaliações, ocorrências, notificações, envios do cadastro
   e decisões, aceites, suporte e auditoria. Quem participou de um acordo continua
   vendo o nome e o CRM da pessoa nele.

Repetir a conclusão num pedido já concluído só refaz o bloqueio e a remoção da foto,
para cobrir uma falha no meio do caminho.

O login de uma conta bloqueada mostra a mensagem genérica de dados inválidos: o
provedor informa o bloqueio mesmo com senha errada, e uma mensagem própria revelaria
que o e-mail tem conta encerrada.

## Implementação

- Migrations `20261203180000_profile_status_closed.sql` (situação `closed`) e
  `20261203180100_privacy_self_service.sql` (tabela
  `private.account_closure_requests`, funções e o modelo de e-mail).
- Funções da própria pessoa: lógica em `private`, invólucro em `public`
  (`privacy_export`, `account_closure_status`, `account_closure_request`,
  `account_closure_cancel`). Da administração, só pelo servidor:
  `account_closure_queue` e `account_close(pedido, quem conclui)`, que exige acesso
  administrativo ativo e não deixa ninguém concluir o próprio encerramento.
- Tela `src/components/screens/privacy-data.tsx`; ação `src/app/perfil/dados/actions.ts`;
  conclusão `src/app/admin/account-closure-actions.ts`.
- Prévias: `/dev/telas/perfil-dados`, `-pendencias` e `-pedido`.
- Testes: `supabase/tests/privacy_self_service.sql` e
  `tests/privacy-self-service.test.tsx`.

## Pendente

- Nova versão da Política de privacidade e dos Termos que descreva o autoatendimento
  e a regra do encerramento. Os textos de 03/12/2026 continuam corretos (pedidos de
  encerramento vão à administração e evidências são conservadas), mas não citam a
  página.
