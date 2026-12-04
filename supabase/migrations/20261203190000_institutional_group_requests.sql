-- Pedido de grupo institucional pelo coordenador (docs/product/institutional-group-requests.md).
-- Quem coordena uma escala pede o grupo; a administração confere a função com a
-- instituição e aprova ou recusa. A aprovação cria o grupo (e a instituição, quando
-- ainda não existe) e o vínculo de aprovador de quem pediu. O pedido sozinho não
-- concede nada: a autorização institucional continua sendo um vínculo registrado pela
-- administração, independente da habilitação profissional e do acesso administrativo.

create table private.group_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id),
  institution_name text not null check (char_length(institution_name) between 3 and 120),
  city text not null check (char_length(city) between 2 and 80),
  uf text not null check (uf ~ '^[A-Z]{2}$'),
  group_name text not null check (char_length(group_name) between 3 and 80),
  requester_function text not null check (char_length(requester_function) between 3 and 120),
  institutional_contact text not null
    check (char_length(institutional_contact) between 5 and 160),
  requires_approval boolean not null,
  notes text check (notes is null or char_length(notes) between 1 and 500),
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'rejected', 'cancelled')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id),
  decision_reason text
    check (decision_reason is null or char_length(decision_reason) between 10 and 500),
  cancelled_at timestamptz,
  institution_id uuid references public.institutions(id),
  group_id uuid references public.groups(id),
  constraint group_requests_approved_group_check check ((status = 'approved') = (group_id is not null)),
  constraint group_requests_rejected_reason_check check (status <> 'rejected' or decision_reason is not null)
);
create index group_requests_requester_idx
  on private.group_requests (requester_id, requested_at desc);
create index group_requests_queue_idx
  on private.group_requests (status, requested_at);
alter table private.group_requests enable row level security;
revoke all on private.group_requests from public, anon, authenticated, service_role;

-- Pode pedir quem tem cadastro aprovado: médico com verificação vigente ou aprovador
-- sem atuação médica. A administração confere a função antes de decidir.
create function private.group_request_eligible(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = person
      and p.status = 'approved'
      and (p.role = 'approver'
        or (p.role = 'doctor' and p.verification_valid_until > now())));
$$;

create function private.group_request_clean(value text) returns text
language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(btrim(coalesce(value, '')), '\s+', ' ', 'g'), '');
$$;

-- Os pedidos da própria pessoa, do mais recente ao mais antigo.
create function private.group_request_context() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sessão inválida';
  end if;
  return jsonb_build_object(
    'eligible', private.group_request_eligible(me),
    'requests', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'institution_name', r.institution_name, 'city', r.city, 'uf', r.uf,
        'group_name', r.group_name, 'requires_approval', r.requires_approval,
        'status', r.status, 'requested_at', r.requested_at, 'decided_at', r.decided_at,
        'decision_reason', r.decision_reason, 'group_id', r.group_id,
        'final_group_name', g.name, 'final_institution_name', i.name)
        order by r.requested_at desc), '[]'::jsonb)
      from (
        select * from private.group_requests
        where requester_id = me
        order by requested_at desc
        limit 20
      ) r
      left join public.groups g on g.id = r.group_id
      left join public.institutions i on i.id = r.institution_id));
end;
$$;

create function private.group_request_submit(input jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  clean_institution text := private.group_request_clean(input->>'institution_name');
  clean_group text := private.group_request_clean(input->>'group_name');
  request_id uuid;
begin
  if me is null then
    raise exception 'Sessão inválida';
  end if;
  if not private.group_request_eligible(me) then
    raise exception 'Seu cadastro precisa estar aprovado e vigente para pedir um grupo';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('group_request:' || me::text, 0));
  if (select count(*) from private.group_requests
      where requester_id = me and status = 'requested') >= 3 then
    raise exception 'Você já tem 3 pedidos em análise';
  end if;
  if (select count(*) from private.group_requests
      where requester_id = me and requested_at > now() - interval '30 days') >= 10 then
    raise exception 'Limite de 10 pedidos em 30 dias atingido';
  end if;
  if exists (
    select 1 from private.group_requests r
    where r.requester_id = me and r.status = 'requested'
      and lower(r.institution_name) = lower(clean_institution)
      and lower(r.group_name) = lower(clean_group)
  ) then
    raise exception 'Já existe um pedido em análise para este grupo';
  end if;

  insert into private.group_requests (
    requester_id, institution_name, city, uf, group_name, requester_function,
    institutional_contact, requires_approval, notes)
  values (
    me, clean_institution,
    private.group_request_clean(input->>'city'),
    upper(private.group_request_clean(input->>'uf')),
    clean_group,
    private.group_request_clean(input->>'requester_function'),
    private.group_request_clean(input->>'institutional_contact'),
    (input->>'requires_approval')::boolean,
    nullif(btrim(coalesce(input->>'notes', '')), ''))
  returning id into request_id;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (me, 'group_request.submitted', 'group_request', request_id,
    jsonb_build_object('requires_approval', (input->>'requires_approval')::boolean));
  return request_id;
end;
$$;

create function private.group_request_cancel(request_ref uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  done uuid;
begin
  if me is null then
    raise exception 'Sessão inválida';
  end if;
  update private.group_requests
  set status = 'cancelled', cancelled_at = now()
  where id = request_ref and requester_id = me and status = 'requested'
  returning id into done;
  if done is null then
    raise exception 'Nenhum pedido em análise com esta referência';
  end if;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (me, 'group_request.cancelled', 'group_request', done, '{}'::jsonb);
end;
$$;

create function public.group_request_context() returns jsonb
language sql stable set search_path = '' as $$
  select private.group_request_context();
$$;
create function public.group_request_submit(input jsonb) returns uuid
language sql set search_path = '' as $$
  select private.group_request_submit(input);
$$;
create function public.group_request_cancel(request_ref uuid) returns void
language sql set search_path = '' as $$
  select private.group_request_cancel(request_ref);
$$;

revoke all on function
  private.group_request_eligible(uuid),
  private.group_request_clean(text),
  private.group_request_context(),
  private.group_request_submit(jsonb),
  private.group_request_cancel(uuid),
  public.group_request_context(),
  public.group_request_submit(jsonb),
  public.group_request_cancel(uuid)
  from public, anon, authenticated;
grant execute on function
  private.group_request_context(),
  private.group_request_submit(jsonb),
  private.group_request_cancel(uuid),
  public.group_request_context(),
  public.group_request_submit(jsonb),
  public.group_request_cancel(uuid)
  to authenticated;

-- Fila da administração: pedidos em análise e decididos nos últimos 30 dias.
create function public.group_request_queue() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'status', r.status, 'institution_name', r.institution_name,
    'city', r.city, 'uf', r.uf, 'group_name', r.group_name,
    'requester_function', r.requester_function,
    'institutional_contact', r.institutional_contact,
    'requires_approval', r.requires_approval, 'notes', r.notes,
    'requested_at', r.requested_at, 'decided_at', r.decided_at,
    'decision_reason', r.decision_reason, 'group_id', r.group_id,
    'requester', jsonb_build_object(
      'id', p.id, 'display_name', p.display_name, 'role', p.role, 'status', p.status,
      'crm_number', p.crm_number, 'crm_state', p.crm_state, 'email', u.email,
      'eligible', private.group_request_eligible(p.id)))
    order by r.status <> 'requested', r.requested_at), '[]'::jsonb)
  from private.group_requests r
  join public.profiles p on p.id = r.requester_id
  left join auth.users u on u.id = r.requester_id
  where r.status = 'requested'
    or coalesce(r.decided_at, r.cancelled_at) > now() - interval '30 days';
$$;

create function private.group_request_admin(actor uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if actor is null or not exists (
    select 1 from public.administrative_access a where a.user_id = actor and a.active
  ) then
    raise exception 'Acesso administrativo necessário';
  end if;
end;
$$;

-- Aprovação: usa uma instituição ativa ou cria a nova com o nome conferido, cria o
-- grupo institucional e o vínculo de aprovador de quem pediu e avisa a pessoa.
create function public.group_request_approve(
  request_ref uuid,
  actor uuid,
  institution_ref uuid,
  new_institution_name text,
  final_group_name text,
  final_requires_approval boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  request_row private.group_requests%rowtype;
  clean_institution text := private.group_request_clean(new_institution_name);
  clean_group text := private.group_request_clean(final_group_name);
  target_institution uuid;
  new_group uuid;
  new_membership uuid;
begin
  perform private.group_request_admin(actor);
  select * into request_row from private.group_requests where id = request_ref for update;
  if not found then
    raise exception 'Pedido de grupo não encontrado';
  end if;
  if request_row.status = 'approved' then
    return jsonb_build_object('group_id', request_row.group_id, 'already_approved', true);
  end if;
  if request_row.status <> 'requested' then
    raise exception 'O pedido não está mais em análise';
  end if;
  if request_row.requester_id = actor then
    raise exception 'Peça a outra pessoa da administração para decidir o seu pedido';
  end if;
  if not private.group_request_eligible(request_row.requester_id) then
    raise exception 'O cadastro de quem pediu não está aprovado e vigente';
  end if;
  if clean_group is null or char_length(clean_group) not between 3 and 80 then
    raise exception 'Use de 3 a 80 caracteres no nome do grupo';
  end if;
  if final_requires_approval is null then
    raise exception 'Defina se o grupo exige aprovação da coordenação';
  end if;
  if (institution_ref is null) = (clean_institution is null) then
    raise exception 'Escolha uma instituição existente ou informe o nome da nova';
  end if;

  if institution_ref is not null then
    select i.id into target_institution
    from public.institutions i where i.id = institution_ref and i.active;
    if not found then
      raise exception 'Instituição não encontrada ou inativa';
    end if;
  else
    if char_length(clean_institution) not between 3 and 120 then
      raise exception 'Use de 3 a 120 caracteres no nome da instituição';
    end if;
    insert into public.institutions (name) values (clean_institution)
    returning id into target_institution;
    insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
    values (actor, 'institution.created', 'institution', target_institution,
      jsonb_build_object('group_request_id', request_ref));
  end if;
  if exists (
    select 1 from public.groups g
    where g.institution_id = target_institution and g.active
      and lower(g.name) = lower(clean_group)
  ) then
    raise exception 'Já existe um grupo ativo com este nome nesta instituição';
  end if;

  insert into public.groups (institution_id, name, requires_approval)
  values (target_institution, clean_group, final_requires_approval)
  returning id into new_group;
  insert into public.group_memberships (group_id, profile_id, role, active)
  values (new_group, request_row.requester_id, 'approver', true)
  returning id into new_membership;
  update private.group_requests
  set status = 'approved', decided_at = now(), decided_by = actor,
    institution_id = target_institution, group_id = new_group
  where id = request_ref;

  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values
    (actor, 'group.created', 'group', new_group,
      jsonb_build_object('group_request_id', request_ref)),
    (actor, 'membership.activated', 'group_membership', new_membership,
      jsonb_build_object('role', 'approver', 'group_request_id', request_ref)),
    (actor, 'group_request.approved', 'group_request', request_ref,
      jsonb_build_object('group_id', new_group, 'institution_id', target_institution,
        'institution_created', institution_ref is null));
  insert into public.notifications (recipient_id, event_type, title, body, href)
  values (request_row.requester_id, 'group_request.approved', 'Pedido de grupo aprovado',
    format('O grupo %s foi criado e você é aprovador. Para incluir os médicos da escala, '
      || 'envie ao suporte o nome e o CRM de cada um.', clean_group),
    '/grupos/' || new_group);

  return jsonb_build_object('group_id', new_group, 'already_approved', false);
end;
$$;

-- Recusa com motivo, que a pessoa lê em Meus grupos.
create function public.group_request_reject(request_ref uuid, actor uuid, reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  request_row private.group_requests%rowtype;
  clean_reason text := nullif(btrim(coalesce(reason, '')), '');
begin
  perform private.group_request_admin(actor);
  select * into request_row from private.group_requests where id = request_ref for update;
  if not found then
    raise exception 'Pedido de grupo não encontrado';
  end if;
  if request_row.status <> 'requested' then
    raise exception 'O pedido não está mais em análise';
  end if;
  if request_row.requester_id = actor then
    raise exception 'Peça a outra pessoa da administração para decidir o seu pedido';
  end if;
  if clean_reason is null or char_length(clean_reason) not between 10 and 500 then
    raise exception 'Explique o motivo em 10 a 500 caracteres';
  end if;

  update private.group_requests
  set status = 'rejected', decided_at = now(), decided_by = actor,
    decision_reason = clean_reason
  where id = request_ref;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (actor, 'group_request.rejected', 'group_request', request_ref, '{}'::jsonb);
  insert into public.notifications (recipient_id, event_type, title, body, href)
  values (request_row.requester_id, 'group_request.rejected', 'Pedido de grupo não aprovado',
    format('O pedido do grupo %s não foi aprovado. Confira o motivo em Meus grupos.',
      request_row.group_name),
    '/grupos');
end;
$$;

revoke all on function public.group_request_queue(),
  public.group_request_approve(uuid, uuid, uuid, text, text, boolean),
  public.group_request_reject(uuid, uuid, text),
  private.group_request_admin(uuid)
  from public, anon, authenticated;
grant execute on function public.group_request_queue(),
  public.group_request_approve(uuid, uuid, uuid, text, text, boolean),
  public.group_request_reject(uuid, uuid, text)
  to service_role;

-- Conta encerrada não mantém pedido em análise.
create function private.cancel_group_requests_on_close() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.group_requests
  set status = 'cancelled', cancelled_at = now()
  where requester_id = new.id and status = 'requested';
  return new;
end;
$$;
revoke all on function private.cancel_group_requests_on_close()
  from public, anon, authenticated;
create trigger profiles_closed_cancel_group_requests
after update of status on public.profiles
for each row when (new.status = 'closed' and old.status is distinct from new.status)
execute function private.cancel_group_requests_on_close();

-- A cópia dos dados do titular inclui os pedidos de grupo.
create or replace function private.privacy_export() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  my_email text;
begin
  if me is null then
    raise exception 'Sessão inválida';
  end if;
  select lower(u.email) into my_email from auth.users u where u.id = me;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (me, 'privacy.data_exported', 'account', me, '{}'::jsonb);

  return jsonb_build_object(
    'formato', 'repassafe.meus-dados.v1',
    'gerado_em', now(),
    'sobre', 'Cópia dos dados pessoais que o Repassafe guarda sobre você, gerada a seu pedido. '
      || 'Não inclui senhas e códigos de acesso (gerenciados pelo provedor de autenticação), '
      || 'registros de segurança, erros técnicos sem dados pessoais nem cópias de segurança. '
      || 'Dados de outras pessoas aparecem só quando fazem parte de um registro de que você participa. '
      || 'A foto do cadastro não vai no arquivo; para outros pedidos, use /suporte.',
    'conta', (
      select jsonb_build_object(
        'id', u.id, 'email', u.email, 'email_confirmado_em', u.email_confirmed_at,
        'telefone', u.phone, 'telefone_confirmado_em', u.phone_confirmed_at,
        'criada_em', u.created_at, 'ultimo_acesso_em', u.last_sign_in_at)
      from auth.users u where u.id = me),
    'perfil', (select to_jsonb(p) - 'verified_by' from public.profiles p where p.id = me),
    'acesso_administrativo', (
      select jsonb_build_object('ativo', a.active, 'motivo', a.reason,
        'concedido_em', a.created_at, 'atualizado_em', a.updated_at)
      from public.administrative_access a where a.user_id = me),
    'cadastro', jsonb_build_object(
      'rascunho', (select to_jsonb(d) from private.registration_drafts d where d.user_id = me),
      'envios', (
        select coalesce(jsonb_agg(to_jsonb(s) - 'user_id' order by s.submitted_at), '[]'::jsonb)
        from private.registration_submissions s where s.user_id = me),
      'decisoes', (
        select coalesce(jsonb_agg(to_jsonb(d) - 'user_id' - 'actor_id' - 'internal_notes'
          order by d.decided_at), '[]'::jsonb)
        from private.registration_decisions d where d.user_id = me),
      'verificacoes_crm', (
        select coalesce(jsonb_agg(to_jsonb(c) - 'profile_id' - 'verified_by' - 'notes'
          order by c.checked_at), '[]'::jsonb)
        from public.crm_verifications c where c.profile_id = me)),
    'aceites_legais', (
      select coalesce(jsonb_agg(to_jsonb(l) - 'user_id' order by l.accepted_at), '[]'::jsonb)
      from private.legal_acceptances l where l.user_id = me),
    'vinculos', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'grupo', g.name, 'papel', m.role, 'ativo', m.active,
        'desde', m.created_at, 'ate', m.ended_at) order by m.created_at), '[]'::jsonb)
      from public.group_memberships m join public.groups g on g.id = m.group_id
      where m.profile_id = me),
    'ofertas_publicadas', (
      select coalesce(jsonb_agg(to_jsonb(o) order by o.starts_at), '[]'::jsonb)
      from public.shift_offers o where o.owner_id = me),
    'candidaturas', (
      select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at), '[]'::jsonb)
      from public.shift_applications a where a.candidate_id = me),
    'repasses', (
      select coalesce(jsonb_agg(to_jsonb(s) - 'institutional_decided_by' order by s.created_at), '[]'::jsonb)
      from public.substitutions s where me in (s.owner_id, s.substitute_id)),
    'acordos', (
      select coalesce(jsonb_agg(to_jsonb(a) || jsonb_build_object(
        'documento', (select jsonb_build_object('texto', d.canonical_content_text,
          'sha256', d.document_sha256, 'gerado_em', d.generated_at)
          from public.agreement_documents d where d.agreement_id = a.id),
        'pagamentos', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'tipo', e.kind, 'pago_em', e.paid_on, 'valor_centavos', e.amount_cents,
            'descricao', e.description, 'informado_por_voce', e.actor_id = me,
            'registrado_em', e.created_at) order by e.created_at), '[]'::jsonb)
          from public.agreement_payment_events e where e.agreement_id = a.id))
        order by a.created_at), '[]'::jsonb)
      from public.shift_agreements a where me in (a.owner_id, a.substitute_id)),
    'realizacao', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'repasse', c.substitution_id, 'situacao', c.status, 'informada_em', c.reported_at,
        'informada_por_voce', c.reported_by = me, 'confirmada_em', c.confirmed_at)
        order by c.reported_at), '[]'::jsonb)
      from public.shift_completions c join public.substitutions s on s.id = c.substitution_id
      where me in (s.owner_id, s.substitute_id)),
    'avaliacoes_feitas', (
      select coalesce(jsonb_agg(to_jsonb(e) - 'evaluatee_id' order by e.created_at), '[]'::jsonb)
      from public.shift_evaluations e where e.evaluator_id = me),
    'avaliacoes_recebidas', (
      select coalesce(jsonb_agg(to_jsonb(e) - 'evaluator_id' order by e.created_at), '[]'::jsonb)
      from public.shift_evaluations e where e.evaluatee_id = me),
    'ocorrencias', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'repasse', x.substitution_id, 'categoria', x.category, 'descricao', x.description,
        'aberta_por_voce', x.opened_by = me, 'situacao', x.status, 'decisao', x.decision,
        'aberta_em', x.created_at, 'analisada_em', x.reviewed_at) order by x.created_at), '[]'::jsonb)
      from public.shift_occurrences x join public.substitutions s on s.id = x.substitution_id
      where me in (s.owner_id, s.substitute_id, x.opened_by)),
    'acordos_registrados', (
      select coalesce(jsonb_agg(to_jsonb(e) - 'approved_by' || jsonb_build_object(
        'historico', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'evento', v.kind, 'feito_por_voce', v.actor_id = me, 'em', v.created_at)
            order by v.sequence), '[]'::jsonb)
          from public.external_agreement_events v where v.agreement_id = e.id))
        order by e.created_at), '[]'::jsonb)
      from public.external_agreements e
      where me in (e.creator_id, e.recipient_id, e.owner_id, e.substitute_id)),
    'agenda', (
      select coalesce(jsonb_agg(to_jsonb(e) - 'owner_id' order by e.starts_at), '[]'::jsonb)
      from public.agenda_entries e where e.owner_id = me),
    'lembretes_de_registros', (
      select coalesce(jsonb_agg(to_jsonb(r) - 'owner_id' order by r.updated_at), '[]'::jsonb)
      from public.agenda_record_reminders r where r.owner_id = me),
    'link_de_calendario', (
      select jsonb_build_object('criado_em', f.created_at, 'ultima_leitura_em', f.last_accessed_at)
      from private.agenda_feeds f where f.owner_id = me),
    'avisos_de_plantoes', (
      select to_jsonb(p) - 'profile_id'
      from private.offer_alert_preferences p where p.profile_id = me),
    'notificacoes', (
      select coalesce(jsonb_agg(to_jsonb(n) - 'recipient_id' order by n.created_at), '[]'::jsonb)
      from public.notifications n where n.recipient_id = me),
    'emails', (
      select coalesce(jsonb_agg(item order by item->>'criado_em'), '[]'::jsonb) from (
        select jsonb_build_object('tipo', d.template, 'para', d.recipient_email,
          'assunto', d.message->>'subject', 'situacao', d.state, 'criado_em', d.created_at,
          'enviado_em', d.attempted_at) item
        from public.notification_email_deliveries d where d.recipient_id = me
        union all
        select jsonb_build_object('tipo', 'registro_do_acordo', 'para', d.recipient_email,
          'assunto', d.message->>'subject', 'situacao', d.state, 'criado_em', d.created_at,
          'enviado_em', d.attempted_at)
        from public.agreement_email_deliveries d where d.recipient_id = me
      ) emails),
    'suporte', (
      select coalesce(jsonb_agg(to_jsonb(r) - 'user_id' order by r.created_at), '[]'::jsonb)
      from private.support_requests r where r.user_id = me),
    'pedidos_de_grupo', (
      select coalesce(jsonb_agg(to_jsonb(r) - 'requester_id' - 'decided_by'
        order by r.requested_at), '[]'::jsonb)
      from private.group_requests r where r.requester_id = me),
    'pedidos_de_encerramento', (
      select coalesce(jsonb_agg(to_jsonb(r) - 'user_id' - 'completed_by' - 'photo_paths'
        order by r.requested_at), '[]'::jsonb)
      from private.account_closure_requests r where r.user_id = me),
    'lista_de_espera', (
      select coalesce(jsonb_agg(to_jsonb(w) order by w.created_at), '[]'::jsonb)
      from public.waitlist_entries w where lower(w.email) = my_email),
    'registro_de_acoes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'evento', a.event_type, 'tipo', a.entity_type, 'referencia', a.entity_id,
        'detalhes', a.metadata, 'em', a.occurred_at) order by a.occurred_at), '[]'::jsonb)
      from public.audit_events a where a.actor_id = me)
  );
end;
$$;

-- Aviso por e-mail da decisão sobre o pedido de grupo, pela fila de avisos críticos.
alter table public.notification_email_deliveries
  drop constraint notification_email_deliveries_template_check;
alter table public.notification_email_deliveries
  add constraint notification_email_deliveries_template_check check (template in (
    'selected', 'candidates', 'approval_pending', 'selection_declined',
    'confirmation_expired', 'approval_rejected', 'cancelled', 'registration_reviewed',
    'account_closed', 'group_request_reviewed'
  ));

create or replace function private.queue_critical_notification_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Só converte identificadores bem formados: esta fila nunca aborta o evento de origem.
  uuid_suffix constant text := '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$';
  offer_row public.shift_offers%rowtype;
  template_name text;
  dedupe text := new.id::text;
  send_until timestamptz := now() + interval '23 hours';
begin
  if new.event_type = 'registration.reviewed' then
    template_name := 'registration_reviewed';
  elsif new.event_type = 'account.closed' then
    template_name := 'account_closed';
  elsif new.event_type in ('group_request.approved', 'group_request.rejected') then
    template_name := 'group_request_reviewed';
  elsif new.event_type = 'external_agreement.accepted' then
    -- As partes já acompanham o próprio convite; só a aprovação depende de terceiro.
    if exists (
      select 1
      from public.external_agreements a
      join public.group_memberships gm on gm.group_id = a.group_id
      where a.id = substring(new.href from '^/acordos/registrados/' || uuid_suffix)::uuid
        and a.status = 'pending_approval'
        and gm.profile_id = new.recipient_id and gm.active and gm.role = 'approver'
    ) then
      template_name := 'approval_pending';
    end if;
  elsif new.event_type in (
    'application.created', 'substitution.selected', 'approval.pending',
    'substitution.declined', 'substitution.confirmation_expired',
    'substitution.rejected', 'substitution.cancelled', 'occurrence.opened'
  ) then
    select * into offer_row from public.shift_offers
      where id = substring(new.href from '^/plantoes/' || uuid_suffix)::uuid;
    if not found then return new; end if;
    template_name := case new.event_type
      when 'application.created' then 'candidates'
      when 'substitution.selected' then 'selected'
      when 'substitution.declined' then 'selection_declined'
      when 'substitution.rejected' then 'approval_rejected'
      when 'substitution.cancelled' then 'cancelled'
      -- O titular só acompanha; quem decide é o aprovador.
      when 'approval.pending' then
        case when new.recipient_id <> offer_row.owner_id then 'approval_pending' end
      -- Quem pode agir após o prazo é o titular, escolhendo outra candidatura.
      when 'substitution.confirmation_expired' then
        case when new.recipient_id = offer_row.owner_id then 'confirmation_expired' end
      -- Desistência e cancelamento tardio chegam à outra parte só por esta linha.
      -- As demais ocorrências são análise administrativa, não aviso de cancelamento.
      when 'occurrence.opened' then
        case when new.title = 'Ocorrência aberta' then 'cancelled' end
    end;
    if template_name = 'candidates' then
      -- No máximo um e-mail por hora por oferta; cada candidatura segue visível no app.
      dedupe := 'candidates/' || offer_row.id || '/' || new.recipient_id || '/'
        || floor(extract(epoch from new.created_at) / 3600)::bigint;
    elsif template_name = 'cancelled' then
      dedupe := 'cancelled/' || offer_row.id || '/' || new.recipient_id;
    elsif template_name = 'selected' then
      select s.confirmation_deadline into send_until
      from public.substitutions s
      where s.offer_id = offer_row.id
        and s.substitute_id = new.recipient_id
        and s.status = 'pending_substitute_confirmation';
      if not found then return new; end if;
    end if;
  end if;

  if template_name is null then return new; end if;

  insert into public.notification_email_deliveries (
    notification_id, dedupe_key, template, recipient_id, recipient_email, href, expires_at
  )
  select new.id, dedupe, template_name, u.id, u.email, new.href, send_until
  from auth.users u
  where u.id = new.recipient_id
    and u.email is not null
    and u.email_confirmed_at is not null
    and u.deleted_at is null
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
