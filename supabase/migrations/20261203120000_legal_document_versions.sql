-- Item 7 da revisão independente de 10/11/2026.
-- Até aqui, cada nova versão dos Termos de uso e da Política de privacidade trocava
-- trechos de public.registration_submit por replace(), com prazos de transição
-- fixos no código da função, e o banco guardava só o hash do texto aceito. O texto
-- só era recuperável pelo histórico do Git, e um texto alterado sem nova versão
-- gravava hashes diferentes sob a mesma versão.
--
-- A partir desta migration, cada versão fica em private.legal_document_versions,
-- com o texto exato que o app exibe e cujo hash grava (JSON.stringify do documento
-- em src/features/registration/legal.ts), a data de vigência e o fim do prazo em
-- que um aceite anterior ainda vale. Publicar uma versão nova passa a ser inserir
-- linhas nesta tabela (ver docs/legal/publicar-nova-versao.md); as funções não
-- mudam mais.

create table private.legal_document_versions (
  document text not null check (document in ('terms', 'privacy')),
  version text not null check (version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  content text not null,
  content_hash text not null
    check (content_hash = encode(sha256(convert_to(content, 'UTF8')), 'hex')),
  effective_from timestamptz not null,
  accepted_until timestamptz,
  published_at timestamptz not null default now(),
  primary key (document, version),
  unique (document, version, content_hash),
  check (accepted_until is null or accepted_until > effective_from)
);
alter table private.legal_document_versions enable row level security;
revoke all on private.legal_document_versions from public, anon, authenticated, service_role;

-- Texto e vigência não mudam depois de publicados. Só o fim do prazo de aceite
-- pode ser definido, quando uma versão seguinte a substitui.
create function private.legal_document_versions_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.document = old.document and new.version = old.version
      and new.content = old.content and new.content_hash = old.content_hash
      and new.effective_from = old.effective_from and new.published_at = old.published_at
    then
      return new;
    end if;
  end if;
  raise exception 'Versão publicada dos documentos não pode ser alterada';
end;
$$;
create trigger legal_document_versions_immutable
  before update or delete on private.legal_document_versions
  for each row execute function private.legal_document_versions_guard();
create trigger legal_document_versions_no_truncate
  before truncate on private.legal_document_versions
  for each statement execute function private.legal_document_versions_guard();

-- Versões já publicadas, reconstruídas do histórico de legal.ts (commits ddd2652,
-- 8c70aa8 e 8eb0b51). Os prazos de transição são os mesmos que estavam em
-- registration_submit: 2026-09-29 até 17/11/2026 0h e 2026-11-15 até 18/11/2026 0h,
-- em Fortaleza.
insert into private.legal_document_versions
  (document, version, content, content_hash, effective_from, accepted_until)
values
  ('terms', '2026-09-29',
   $doc${"title":"Termos de uso","version":"2026-09-29","sections":[["Responsável e serviço","Alexandre Oliveira é o responsável pelo Repassafe. A plataforma organiza ofertas, candidaturas, confirmações e evidências de repasses de plantões. Não presta atendimento médico, não emprega participantes e não processa o pagamento combinado entre eles."],["Conta e habilitação","Forneça dados verdadeiros e mantenha seus contatos atualizados. Confirmar a conta não habilita a atuação médica. A verificação profissional e a autorização de cada instituição são processos distintos. A aprovação de grupos não concede direitos médicos. Guarde sua senha e comunique suspeitas de uso indevido pelo canal de suporte."],["Compromissos","Revise horário, local, valor e condições antes de aceitar um plantão. As partes respondem pelas informações declaradas e pelo cumprimento dos acordos. A plataforma preserva os registros de confirmação e permite comunicar ocorrências; uma avaliação não substitui apuração profissional ou institucional."],["Uso permitido","Não cadastre informações de pacientes, prontuários ou dados de saúde nas mensagens, fotos e documentos. Não use contas de terceiros, publique informações falsas ou tente acessar dados sem autorização. A equipe pode solicitar correções ou restringir o acesso, registrando o motivo e oferecendo orientação ao titular."],["Disponibilidade e alterações","Falhas técnicas podem interromper o serviço. Confira as confirmações registradas e procure suporte quando houver dúvida. Alterações relevantes destes termos serão comunicadas com nova versão; os aceites anteriores ficam registrados. As condições acordadas entre as partes permanecem nos respectivos históricos."],["Suporte e encerramento","Em /suporte, envie sua solicitação e guarde o protocolo. Pedidos de correção, contestação, encerramento de conta e exercício de direitos de privacidade são encaminhados à administração. O encerramento não apaga automaticamente evidências cuja conservação seja necessária para cumprir obrigações ou defender direitos."]]}$doc$,
   '25647c2cdc40fd88c3fe1057e975bd71ed4b0fafe08f7c45c942c0c757eda280',
   timestamptz '2026-09-29 00:00:00-03', timestamptz '2026-11-17 00:00:00-03'),
  ('privacy', '2026-09-29',
   $doc${"title":"Política de privacidade","version":"2026-09-29","sections":[["Responsável e contato","Alexandre Oliveira é o responsável pelo tratamento de dados no Repassafe. Use /suporte e selecione Privacidade para exercer seus direitos. O formulário gera um protocolo e permite consultar a resposta. Nenhum CNPJ ou endereço eletrônico é presumido nesta política."],["Dados e finalidades","Tratamos identificação civil, CPF, nascimento, contatos e foto para identificar o titular e prevenir duplicidades; CRM, UF, especialidade e RQE para verificar a atuação; vínculos declarados para contextualizar o cadastro; e ofertas, candidaturas, acordos e ocorrências para operar os repasses. Senhas e confirmações de contatos são gerenciadas pelo provedor de autenticação. Não envie dados de pacientes."],["Fundamentos","O cadastro e os acordos usam dados necessários à execução do serviço e a procedimentos solicitados pelo titular. Registros de segurança e prevenção de abuso atendem à proteção da operação, com acesso limitado. Obrigações legais e defesa de direitos podem justificar conservação de evidências. O aceite desta política registra sua ciência; não constitui autorização genérica para finalidades diferentes."],["Acesso e fornecedores","Dados civis e documentos são restritos ao próprio titular e à equipe autorizada. Outros participantes recebem informações profissionais necessárias ao fluxo; declarações não confirmam vínculos institucionais. Usamos Supabase para autenticação, banco e arquivos e Vercel para hospedagem. Essas operações podem envolver infraestrutura fora do Brasil, sujeita às condições aplicáveis dos fornecedores. SMS aguarda configuração de provedor e não produz confirmação fictícia."],["Conservação e proteção","Restringimos permissões, protegemos arquivos em armazenamento privado e registramos ações relevantes. Dados ficam enquanto necessários à conta, aos acordos, às obrigações aplicáveis e à resolução de disputas; a equipe avalia exclusão ou anonimização quando essas finalidades cessam. Cópias de segurança seguem sua retenção operacional. Cookies de sessão mantêm a autenticação; não são usados para publicidade nesta versão."],["Direitos","Você pode pedir confirmação do tratamento, acesso, correção, esclarecimento sobre compartilhamento, revisão de decisões e, quando cabível, portabilidade, anonimização ou exclusão. A equipe pode verificar sua identidade sem solicitar a senha. Caso a resposta não resolva seu pedido, é possível recorrer à ANPD. Mudanças relevantes serão comunicadas e versionadas."]]}$doc$,
   '79f00dd1a0020665a3e5b94d881489f7a682c8d8559a091f0e2574083a313909',
   timestamptz '2026-09-29 00:00:00-03', timestamptz '2026-11-17 00:00:00-03'),
  ('terms', '2026-11-15',
   $doc${"title":"Termos de uso","version":"2026-11-15","sections":[["Responsável e serviço","Alexandre Oliveira é o responsável pelo Repassafe. A plataforma organiza ofertas, candidaturas, confirmações e evidências de repasses de plantões, além de uma agenda pessoal de plantões e pagamentos. Não presta atendimento médico, não emprega participantes e não processa o pagamento combinado entre eles."],["Conta e habilitação","Forneça dados verdadeiros e mantenha seus contatos atualizados. Confirmar a conta não habilita a atuação médica. A verificação profissional e a autorização de cada instituição são processos distintos. A aprovação de grupos não concede direitos médicos. Guarde sua senha e comunique suspeitas de uso indevido pelo canal de suporte."],["Compromissos","Revise horário, local, valor e condições antes de aceitar um plantão. As partes respondem pelas informações declaradas e pelo cumprimento dos acordos. A plataforma preserva os registros de confirmação e permite comunicar ocorrências; uma avaliação não substitui apuração profissional ou institucional."],["Agenda pessoal","A agenda é uma ferramenta de organização individual. As anotações que você cria são visíveis apenas para você, não têm o aceite de outra parte e não constituem acordo registrado nem prova de compromisso entre pessoas; para isso, use o registro de acordo. Você responde pelo que anota, inclusive nomes de instituições ou colegas, e pode editar ou excluir as anotações a qualquer momento. Os lembretes de pagamento aparecem na central de notificações e podem ser ajustados ou desligados. O botão de cobrança abre o seu WhatsApp com uma mensagem para você revisar; o Repassafe não envia mensagens a terceiros e não intermedeia pagamentos."],["Uso permitido","Não cadastre informações de pacientes, prontuários ou dados de saúde nas mensagens, anotações, fotos e documentos. Não use contas de terceiros, publique informações falsas ou tente acessar dados sem autorização. A equipe pode solicitar correções ou restringir o acesso, registrando o motivo e oferecendo orientação ao titular."],["Disponibilidade e alterações","Falhas técnicas podem interromper o serviço. Confira as confirmações registradas e procure suporte quando houver dúvida. Alterações relevantes destes termos serão comunicadas com nova versão; os aceites anteriores ficam registrados. As condições acordadas entre as partes permanecem nos respectivos históricos."],["Suporte e encerramento","Em /suporte, envie sua solicitação e guarde o protocolo. Pedidos de correção, contestação, encerramento de conta e exercício de direitos de privacidade são encaminhados à administração. O encerramento não apaga automaticamente evidências cuja conservação seja necessária para cumprir obrigações ou defender direitos."],["O que mudou nesta versão","Versão de 15/11/2026: inclui a agenda pessoal, com anotações, lembretes de pagamento e cobrança pelo WhatsApp. A versão anterior, de 29/09/2026, permanece registrada nos aceites feitos até esta data."]]}$doc$,
   '1e4773688f20886edcd40ec77b83b74892a8ed899edf99a8e2c5e33ff1a10f5f',
   timestamptz '2026-11-15 00:00:00-03', timestamptz '2026-11-18 00:00:00-03'),
  ('privacy', '2026-11-15',
   $doc${"title":"Política de privacidade","version":"2026-11-15","sections":[["Responsável e contato","Alexandre Oliveira é o responsável pelo tratamento de dados no Repassafe. Use /suporte e selecione Privacidade para exercer seus direitos. O formulário gera um protocolo e permite consultar a resposta. Nenhum CNPJ ou endereço eletrônico é presumido nesta política."],["Dados e finalidades","Tratamos identificação civil, CPF, nascimento, contatos e foto para identificar o titular e prevenir duplicidades; CRM, UF, especialidade e RQE para verificar a atuação; vínculos declarados para contextualizar o cadastro; ofertas, candidaturas, acordos e ocorrências para operar os repasses; o e-mail confirmado para enviar o registro final do acordo e avisos críticos; e, na agenda pessoal, datas, horários, local, setor, valores, prazos, forma de pagamento, nome de quem paga ou recebe e observações que você informa, para organizar seus plantões e lembrar pagamentos. Senhas e confirmações de contatos são gerenciadas pelo provedor de autenticação. Não envie dados de pacientes."],["Fundamentos","O cadastro, os acordos e a agenda usam dados necessários à execução do serviço e a procedimentos solicitados pelo titular. Registros de segurança e prevenção de abuso atendem à proteção da operação, com acesso limitado. Obrigações legais e defesa de direitos podem justificar conservação de evidências. O aceite desta política registra sua ciência; não constitui autorização genérica para finalidades diferentes."],["Agenda pessoal","As anotações da agenda ficam visíveis somente para você; aprovadores, outros participantes e a equipe não as consultam pela plataforma. Repasses e acordos de que você já participa aparecem na sua agenda a partir dos registros existentes. Ao informar uma instituição, cooperativa ou colega, use apenas o necessário para identificar quem paga ou recebe; não informe CPF, telefone, e-mail nem dados de pacientes. Os lembretes geram avisos internos sem valor, nomes ou local, e não são enviados por e-mail. O botão de cobrança abre o seu WhatsApp com uma mensagem montada no seu aparelho; o conteúdo só chega ao WhatsApp se você decidir enviar. Você pode editar ou excluir as anotações a qualquer momento, e a exclusão é definitiva."],["Acesso e fornecedores","Dados civis e documentos são restritos ao próprio titular e à equipe autorizada. Outros participantes recebem informações profissionais necessárias ao fluxo; declarações não confirmam vínculos institucionais. Usamos Supabase para autenticação, banco e arquivos, Vercel para hospedagem e Resend para enviar por e-mail o registro final do acordo e avisos críticos, como seleção, prazo de confirmação, cancelamento e decisão de cadastro. Nesses envios, o Resend recebe o endereço do destinatário e um resumo mínimo: o tipo de aviso, o prazo de resposta quando houver e um link que exige entrar na conta, sem dados do plantão, valores ou campos livres. Essas operações podem envolver infraestrutura fora do Brasil, sujeita às condições aplicáveis dos fornecedores. SMS aguarda configuração de provedor e não produz confirmação fictícia."],["Conservação e proteção","Restringimos permissões, protegemos arquivos em armazenamento privado e registramos ações relevantes. Dados ficam enquanto necessários à conta, aos acordos, às obrigações aplicáveis e à resolução de disputas; a equipe avalia exclusão ou anonimização quando essas finalidades cessam. Anotações da agenda ficam até você excluí-las ou encerrar a conta. Cópias de segurança seguem sua retenção operacional. Cookies de sessão mantêm a autenticação; não são usados para publicidade nesta versão."],["Direitos","Você pode pedir confirmação do tratamento, acesso, correção, esclarecimento sobre compartilhamento, revisão de decisões e, quando cabível, portabilidade, anonimização ou exclusão. A equipe pode verificar sua identidade sem solicitar a senha. Caso a resposta não resolva seu pedido, é possível recorrer à ANPD. Mudanças relevantes serão comunicadas e versionadas."],["O que mudou nesta versão","Versão de 15/11/2026: inclui a agenda pessoal (dados anotados, quem vê, lembretes, cobrança pelo WhatsApp e exclusão) e o Resend como fornecedor dos e-mails do registro final e dos avisos críticos. A versão anterior, de 29/09/2026, permanece registrada nos aceites feitos até esta data."]]}$doc$,
   'e023612c69aa209696ef706ad907058b87187435245029aab3cdf9d2146fcec1',
   timestamptz '2026-11-15 00:00:00-03', timestamptz '2026-11-18 00:00:00-03'),
  ('terms', '2026-11-16',
   $doc${"title":"Termos de uso","version":"2026-11-16","sections":[["Responsável e serviço","Alexandre Oliveira é o responsável pelo Repassafe. A plataforma organiza ofertas, candidaturas, confirmações e evidências de repasses de plantões, além de uma agenda pessoal de plantões e pagamentos. Não presta atendimento médico, não emprega participantes e não processa o pagamento combinado entre eles."],["Conta e habilitação","Forneça dados verdadeiros e mantenha seus contatos atualizados. Confirmar a conta não habilita a atuação médica. A verificação profissional e a autorização de cada instituição são processos distintos. A aprovação de grupos não concede direitos médicos. Guarde sua senha e comunique suspeitas de uso indevido pelo canal de suporte."],["Compromissos","Revise horário, local, valor e condições antes de aceitar um plantão. As partes respondem pelas informações declaradas e pelo cumprimento dos acordos. A plataforma preserva os registros de confirmação e permite comunicar ocorrências; uma avaliação não substitui apuração profissional ou institucional."],["Agenda pessoal","A agenda é uma ferramenta de organização individual. As anotações que você cria são visíveis apenas para você, não têm o aceite de outra parte e não constituem acordo registrado nem prova de compromisso entre pessoas; para isso, use o registro de acordo. Você responde pelo que anota, inclusive nomes de instituições ou colegas, e pode editar ou excluir as anotações a qualquer momento. Você pode baixar um arquivo para a agenda do celular, que não se atualiza depois, e repassar um plantão anotado pela publicação ou pelo acordo registrado, com os dados já preenchidos; o repasse segue as regras do fluxo escolhido, e a anotação não vira acordo. Os lembretes de pagamento aparecem na central de notificações e podem ser ajustados ou desligados. O botão de cobrança abre o seu WhatsApp com uma mensagem para você revisar; o Repassafe não envia mensagens a terceiros e não intermedeia pagamentos."],["Uso permitido","Não cadastre informações de pacientes, prontuários ou dados de saúde nas mensagens, anotações, fotos e documentos. Não use contas de terceiros, publique informações falsas ou tente acessar dados sem autorização. A equipe pode solicitar correções ou restringir o acesso, registrando o motivo e oferecendo orientação ao titular."],["Disponibilidade e alterações","Falhas técnicas podem interromper o serviço. Confira as confirmações registradas e procure suporte quando houver dúvida. Alterações relevantes destes termos serão comunicadas com nova versão; os aceites anteriores ficam registrados. As condições acordadas entre as partes permanecem nos respectivos históricos."],["Suporte e encerramento","Em /suporte, envie sua solicitação e guarde o protocolo. Pedidos de correção, contestação, encerramento de conta e exercício de direitos de privacidade são encaminhados à administração. O encerramento não apaga automaticamente evidências cuja conservação seja necessária para cumprir obrigações ou defender direitos."],["O que mudou nesta versão","Versão de 16/11/2026: inclui o arquivo para a agenda do celular e o repasse de um plantão a partir da agenda. A versão de 15/11/2026 incluiu a agenda pessoal, com anotações, lembretes de pagamento e cobrança pelo WhatsApp. Os aceites das versões anteriores, de 15/11/2026 e 29/09/2026, permanecem registrados."]]}$doc$,
   '6f57a1a095b2df1b3fdb9bdc3cd2b25c0615ffbf5ae5754692b6ad74cb2921ea',
   timestamptz '2026-11-16 00:00:00-03', null),
  ('privacy', '2026-11-16',
   $doc${"title":"Política de privacidade","version":"2026-11-16","sections":[["Responsável e contato","Alexandre Oliveira é o responsável pelo tratamento de dados no Repassafe. Use /suporte e selecione Privacidade para exercer seus direitos. O formulário gera um protocolo e permite consultar a resposta. Nenhum CNPJ ou endereço eletrônico é presumido nesta política."],["Dados e finalidades","Tratamos identificação civil, CPF, nascimento, contatos e foto para identificar o titular e prevenir duplicidades; CRM, UF, especialidade e RQE para verificar a atuação; vínculos declarados para contextualizar o cadastro; ofertas, candidaturas, acordos e ocorrências para operar os repasses; o e-mail para enviar mensagens de acesso à conta e, depois de confirmado, o registro final do acordo e avisos críticos; e, na agenda pessoal, datas, horários, local, setor, valores, prazos, forma de pagamento, nome de quem paga ou recebe e observações que você informa, para organizar seus plantões e lembrar pagamentos. Senhas e confirmações de contatos são gerenciadas pelo provedor de autenticação. Não envie dados de pacientes."],["Fundamentos","O cadastro, os acordos e a agenda usam dados necessários à execução do serviço e a procedimentos solicitados pelo titular. Registros de segurança e prevenção de abuso atendem à proteção da operação, com acesso limitado. Obrigações legais e defesa de direitos podem justificar conservação de evidências. O aceite desta política registra sua ciência; não constitui autorização genérica para finalidades diferentes."],["Agenda pessoal","As anotações da agenda ficam visíveis somente para você; aprovadores, outros participantes e a equipe não as consultam pela plataforma. Repasses e acordos de que você já participa aparecem na sua agenda a partir dos registros existentes. Ao informar uma instituição, cooperativa ou colega, use apenas o necessário para identificar quem paga ou recebe; não informe CPF, telefone, e-mail nem dados de pacientes. Os lembretes geram avisos internos sem valor, nomes ou local, e não são enviados por e-mail. O arquivo para a agenda do celular é gerado a seu pedido e entregue só a você, com local, setor e horários e, apenas se você marcar, valor e nome de quem paga ou recebe; se a agenda do aparelho sincroniza com outro serviço, o conteúdo segue as regras desse serviço. Ao repassar um plantão a partir da agenda, data, horário, local e setor são copiados para a publicação ou o acordo registrado, que você revisa antes de enviar; a anotação continua privada. O botão de cobrança abre o seu WhatsApp com uma mensagem montada no seu aparelho; o conteúdo só chega ao WhatsApp se você decidir enviar. Você pode editar ou excluir as anotações a qualquer momento, e a exclusão é definitiva."],["Acesso e fornecedores","Dados civis e documentos são restritos ao próprio titular e à equipe autorizada. Outros participantes recebem informações profissionais necessárias ao fluxo; declarações não confirmam vínculos institucionais. Usamos Supabase para autenticação, banco e arquivos, Vercel para hospedagem e Resend para enviar e-mails. O Resend envia as mensagens de acesso à conta, como confirmação de cadastro, recuperação de senha, alteração de e-mail e convites; nelas, recebe o endereço do destinatário, o novo endereço quando houver troca e um link ou código de uso único. Também envia o registro final do acordo e avisos críticos, como seleção, prazo de confirmação, cancelamento e decisão de cadastro; nesses envios, recebe o endereço do destinatário e um resumo mínimo: o tipo de aviso, o prazo de resposta quando houver e um link que exige entrar na conta, sem dados do plantão, valores ou campos livres. Essas operações podem envolver infraestrutura fora do Brasil, sujeita às condições aplicáveis dos fornecedores. SMS aguarda configuração de provedor e não produz confirmação fictícia."],["Conservação e proteção","Restringimos permissões, protegemos arquivos em armazenamento privado e registramos ações relevantes. Dados ficam enquanto necessários à conta, aos acordos, às obrigações aplicáveis e à resolução de disputas; a equipe avalia exclusão ou anonimização quando essas finalidades cessam. Anotações da agenda ficam até você excluí-las ou encerrar a conta. Cópias de segurança seguem sua retenção operacional. Cookies de sessão mantêm a autenticação; não são usados para publicidade nesta versão."],["Direitos","Você pode pedir confirmação do tratamento, acesso, correção, esclarecimento sobre compartilhamento, revisão de decisões e, quando cabível, portabilidade, anonimização ou exclusão. A equipe pode verificar sua identidade sem solicitar a senha. Caso a resposta não resolva seu pedido, é possível recorrer à ANPD. Mudanças relevantes serão comunicadas e versionadas."],["O que mudou nesta versão","Versão de 16/11/2026: informa que as mensagens de acesso à conta, como confirmação de cadastro e recuperação de senha, também são enviadas pelo Resend, e inclui o arquivo para a agenda do celular e o repasse a partir da agenda. A versão de 15/11/2026 incluiu a agenda pessoal (dados anotados, quem vê, lembretes, cobrança pelo WhatsApp e exclusão) e o Resend como fornecedor dos e-mails do registro final e dos avisos críticos. Os aceites das versões anteriores, de 15/11/2026 e 29/09/2026, permanecem registrados."]]}$doc$,
   'c01c8fbb7768c954cac4e2b575b7b88ceb8740b1ec13e8ab839a7a1de3fd9457',
   timestamptz '2026-11-16 00:00:00-03', null);

-- Versão vigente de um documento: a mais recente já em vigor.
create function private.legal_current_version(doc text) returns text
language sql stable security definer set search_path = '' as $$
  select v.version
  from private.legal_document_versions v
  where v.document = doc and v.effective_from <= now()
  order by v.effective_from desc
  limit 1;
$$;

-- Um aceite vale se for da versão vigente ou de uma anterior ainda dentro do prazo.
create function private.legal_version_open(doc text, doc_version text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from private.legal_document_versions v
    where v.document = doc
      and v.version = doc_version
      and v.effective_from <= now()
      and (v.version = private.legal_current_version(doc) or now() < v.accepted_until)
  );
$$;

create function private.legal_acceptance_valid(target_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select count(distinct a.document) = 2
  from private.legal_acceptances a
  where a.user_id = target_user
    and private.legal_version_open(a.document, a.version);
$$;

revoke all on function private.legal_current_version(text),
  private.legal_version_open(text, text),
  private.legal_acceptance_valid(uuid),
  private.legal_document_versions_guard()
  from public, anon, authenticated, service_role;

-- O aceite só é gravado para uma versão aberta e com o mesmo hash do texto
-- registrado. Assim o aceite sempre aponta para um texto guardado no banco.
create or replace function public.registration_accept(
  target_user uuid, document_version text, terms_hash text, privacy_hash text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.legal_version_open('terms', document_version)
    or not private.legal_version_open('privacy', document_version) then
    raise exception 'Versão dos documentos não vigente';
  end if;
  if not exists (
      select 1 from private.legal_document_versions
      where document = 'terms' and version = document_version and content_hash = terms_hash)
    or not exists (
      select 1 from private.legal_document_versions
      where document = 'privacy' and version = document_version and content_hash = privacy_hash)
  then
    raise exception 'Texto dos documentos diferente da versão registrada';
  end if;
  insert into private.legal_acceptances(user_id, document, version, content_hash)
  values (target_user, 'terms', document_version, terms_hash),
    (target_user, 'privacy', document_version, privacy_hash)
  on conflict do nothing;
end;
$$;
revoke all on function public.registration_accept(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.registration_accept(uuid, text, text, text) to service_role;

-- Aceites novos referenciam o texto registrado. Os anteriores a esta migration
-- não são reconferidos (not valid): continuam valendo pela versão, como antes.
alter table private.legal_acceptances
  add constraint legal_acceptances_document_version_fkey
  foreign key (document, version, content_hash)
  references private.legal_document_versions (document, version, content_hash)
  not valid;

-- Envio do cadastro: a condição com versões e prazos fixos dá lugar à consulta
-- da tabela. Esta é a última troca de texto em registration_submit.
do $$
declare
  definition text;
  original text;
begin
  definition := replace(
    pg_get_functiondef('public.registration_submit(uuid,integer)'::regprocedure), chr(13), '');
  original := definition;
  definition := replace(definition,
    '(select count(distinct document) from private.legal_acceptances where user_id=target_user and (version=''2026-11-16'' or (version=''2026-11-15'' and now() < timestamptz ''2026-11-18 03:00:00+00'') or (version=''2026-09-29'' and now() < timestamptz ''2026-11-17 03:00:00+00'')))<>2',
    'not private.legal_acceptance_valid(target_user)');
  if definition = original then
    raise exception 'Envio de cadastro incompatível com o versionamento dos documentos';
  end if;
  execute definition;
end;
$$;
