-- Direitos do titular em autoatendimento (docs/product/privacy-self-service.md):
-- baixar uma cópia dos próprios dados e pedir o encerramento da conta. O pedido só é
-- aceito sem compromissos em aberto com outras pessoas; a conclusão fica com a
-- administração, que apaga o que serve só ao uso do app e preserva as evidências.

create table private.account_closure_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  reason text check (reason is null or length(reason) between 1 and 500),
  state text not null default 'requested'
    check (state in ('requested', 'cancelled', 'completed')),
  requested_at timestamptz not null default now(),
  cancelled_at timestamptz,
  completed_at timestamptz,
  completed_by uuid references auth.users(id),
  -- Fotos a remover do armazenamento; repetir a conclusão tenta de novo.
  photo_paths text[] not null default '{}'
);
create unique index account_closure_requests_open_idx
  on private.account_closure_requests (user_id) where state = 'requested';
create index account_closure_requests_user_idx
  on private.account_closure_requests (user_id, requested_at desc);
alter table private.account_closure_requests enable row level security;
revoke all on private.account_closure_requests from public, anon, authenticated, service_role;

-- Compromissos que envolvem outras pessoas e precisam terminar antes do encerramento.
-- Cada item leva ao lugar onde a pessoa resolve a pendência pelo fluxo normal.
create function private.account_closure_blockers(target uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(item order by item->>'starts_at' nulls first, item->>'href'), '[]'::jsonb)
  from (
    select jsonb_build_object('kind', 'administrative_access', 'href', null, 'starts_at', null) item
    from public.administrative_access a
    where a.user_id = target and a.active
    union all
    select jsonb_build_object('kind', 'open_offer', 'href', '/plantoes/' || o.id, 'starts_at', o.starts_at)
    from public.shift_offers o
    where o.owner_id = target
      and o.status in ('open_normal', 'open_emergency', 'selection_in_progress')
    union all
    select jsonb_build_object('kind', 'application', 'href', '/plantoes/' || o.id, 'starts_at', o.starts_at)
    from public.shift_applications a
    join public.shift_offers o on o.id = a.offer_id
    where a.candidate_id = target
      and a.status in ('active', 'selected_pending_confirmation')
    union all
    select jsonb_build_object(
      'kind', case when s.status = 'confirmed' then 'upcoming_shift' else 'substitution' end,
      'href', '/plantoes/' || o.id, 'starts_at', o.starts_at)
    from public.substitutions s
    join public.shift_offers o on o.id = s.offer_id
    where target in (s.owner_id, s.substitute_id)
      and (s.status in ('pending_substitute_confirmation', 'pending_institutional_approval')
        or (s.status = 'confirmed' and o.ends_at > now()))
    union all
    select jsonb_build_object('kind', 'completion', 'href', '/plantoes/' || s.offer_id, 'starts_at', null)
    from public.shift_completions c
    join public.substitutions s on s.id = c.substitution_id
    where target in (s.owner_id, s.substitute_id)
      and c.status = 'pending_confirmation'
    union all
    select jsonb_build_object('kind', 'occurrence', 'href', '/plantoes/' || s.offer_id, 'starts_at', null)
    from public.shift_occurrences x
    join public.substitutions s on s.id = x.substitution_id
    where target in (s.owner_id, s.substitute_id, x.opened_by)
      and x.status = 'open'
    union all
    select jsonb_build_object(
      'kind', case when e.status = 'confirmed' then 'registered_upcoming' else 'registered_pending' end,
      'href', '/acordos/registrados/' || e.id, 'starts_at', e.starts_at)
    from public.external_agreements e
    where target in (e.creator_id, e.recipient_id, e.owner_id, e.substitute_id)
      and (e.status in ('pending_acceptance', 'pending_approval')
        or (e.status = 'confirmed' and e.ends_at > now()))
    union all
    select jsonb_build_object('kind', 'group_manager', 'href', '/grupos/' || g.id, 'starts_at', null)
    from public.group_memberships m
    join public.groups g on g.id = m.group_id
    where m.profile_id = target and m.active and m.role = 'manager' and g.active
      and exists (
        select 1 from public.group_memberships other
        where other.group_id = g.id and other.active and other.profile_id <> target)
  ) blockers;
$$;

-- Cópia dos dados pessoais da própria pessoa. Dados de terceiros só entram quando
-- fazem parte de um registro de que ela participa (o acordo, por exemplo); notas
-- internas e a identificação de quem analisou ou decidiu ficam de fora.
create function private.privacy_export() returns jsonb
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

-- Situação do encerramento para a própria pessoa: pedido em análise e pendências.
create function private.account_closure_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sessão inválida';
  end if;
  return jsonb_build_object(
    'request', (
      select jsonb_build_object('id', r.id, 'requested_at', r.requested_at, 'reason', r.reason)
      from private.account_closure_requests r
      where r.user_id = me and r.state = 'requested'),
    'blockers', private.account_closure_blockers(me));
end;
$$;

create function private.account_closure_request(request_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  clean_reason text := nullif(trim(coalesce(request_reason, '')), '');
  request_id uuid;
begin
  if me is null then
    raise exception 'Sessão inválida';
  end if;
  if exists (select 1 from public.profiles p where p.id = me and p.status = 'closed') then
    raise exception 'A conta já foi encerrada';
  end if;
  if length(clean_reason) > 500 then
    raise exception 'Use até 500 caracteres no motivo';
  end if;
  if exists (
    select 1 from private.account_closure_requests r
    where r.user_id = me and r.state = 'requested'
  ) then
    raise exception 'Já existe um pedido de encerramento em análise';
  end if;
  if jsonb_array_length(private.account_closure_blockers(me)) > 0 then
    raise exception 'Resolva as pendências antes de pedir o encerramento';
  end if;

  insert into private.account_closure_requests (user_id, reason)
  values (me, clean_reason)
  returning id into request_id;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (me, 'account.closure_requested', 'account', request_id, '{}'::jsonb);
  return request_id;
end;
$$;

create function private.account_closure_cancel() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  request_id uuid;
begin
  if me is null then
    raise exception 'Sessão inválida';
  end if;
  update private.account_closure_requests
  set state = 'cancelled', cancelled_at = now()
  where user_id = me and state = 'requested'
  returning id into request_id;
  if request_id is null then
    raise exception 'Nenhum pedido de encerramento em análise';
  end if;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (me, 'account.closure_cancelled', 'account', request_id, '{}'::jsonb);
end;
$$;

create function public.privacy_export() returns jsonb
language sql set search_path = '' as $$
  select private.privacy_export();
$$;
create function public.account_closure_status() returns jsonb
language sql stable set search_path = '' as $$
  select private.account_closure_status();
$$;
create function public.account_closure_request(request_reason text) returns uuid
language sql set search_path = '' as $$
  select private.account_closure_request(request_reason);
$$;
create function public.account_closure_cancel() returns void
language sql set search_path = '' as $$
  select private.account_closure_cancel();
$$;

revoke all on function
  private.account_closure_blockers(uuid),
  private.privacy_export(),
  private.account_closure_status(),
  private.account_closure_request(text),
  private.account_closure_cancel(),
  public.privacy_export(),
  public.account_closure_status(),
  public.account_closure_request(text),
  public.account_closure_cancel()
  from public, anon, authenticated;
grant execute on function
  private.privacy_export(),
  private.account_closure_status(),
  private.account_closure_request(text),
  private.account_closure_cancel(),
  public.privacy_export(),
  public.account_closure_status(),
  public.account_closure_request(text),
  public.account_closure_cancel()
  to authenticated;

-- Fila da administração: pedidos em análise e concluídos nos últimos 30 dias.
create function public.account_closure_queue() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'user_id', r.user_id, 'state', r.state, 'reason', r.reason,
    'requested_at', r.requested_at, 'completed_at', r.completed_at,
    'display_name', p.display_name, 'email', u.email,
    'blockers', case when r.state = 'requested'
      then jsonb_array_length(private.account_closure_blockers(r.user_id)) else 0 end)
    order by r.state <> 'requested', r.requested_at), '[]'::jsonb)
  from private.account_closure_requests r
  join auth.users u on u.id = r.user_id
  left join public.profiles p on p.id = r.user_id
  where r.state = 'requested'
    or (r.state = 'completed' and r.completed_at > now() - interval '30 days');
$$;

-- Conclusão pela administração. Apaga o que serve só ao uso do app, desfaz vínculos
-- e convites e marca o perfil como encerrado. Preserva ofertas, candidaturas,
-- repasses, acordos, pagamentos informados, avaliações, ocorrências, notificações,
-- envios do cadastro e decisões, aceites, suporte e auditoria. Devolve as fotos a
-- remover do armazenamento; o bloqueio do login é feito pelo servidor, na sequência.
create function public.account_close(request_ref uuid, actor uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  request_row private.account_closure_requests%rowtype;
  target uuid;
  photos text[];
  alone_groups uuid[];
begin
  if actor is null or not exists (
    select 1 from public.administrative_access a where a.user_id = actor and a.active
  ) then
    raise exception 'Acesso administrativo necessário';
  end if;
  select * into request_row from private.account_closure_requests
  where id = request_ref for update;
  if not found then
    raise exception 'Pedido de encerramento não encontrado';
  end if;
  target := request_row.user_id;
  if request_row.state = 'completed' then
    return jsonb_build_object('user_id', target, 'photos', to_jsonb(request_row.photo_paths),
      'already_closed', true);
  end if;
  if request_row.state <> 'requested' then
    raise exception 'O titular cancelou o pedido';
  end if;
  if target = actor then
    raise exception 'Peça a outra pessoa da administração para concluir o seu encerramento';
  end if;
  if jsonb_array_length(private.account_closure_blockers(target)) > 0 then
    raise exception 'O titular tem pendências; o encerramento não foi feito';
  end if;

  select coalesce(array_agg(distinct path), '{}') into photos from (
    select p.photo_path path from public.profiles p where p.id = target and p.photo_path is not null
    union all
    select d.photo_path from private.registration_drafts d
    where d.user_id = target and d.photo_path is not null
  ) stored;
  -- Grupos de colegas em que a pessoa é a única participante ativa deixam de existir.
  select coalesce(array_agg(m.group_id), '{}') into alone_groups
  from public.group_memberships m
  join public.groups g on g.id = m.group_id
  where m.profile_id = target and m.active and m.role = 'manager' and g.active
    and not exists (
      select 1 from public.group_memberships other
      where other.group_id = g.id and other.active and other.profile_id <> target);

  delete from public.agenda_entries where owner_id = target;
  delete from public.agenda_record_reminders where owner_id = target;
  delete from private.agenda_feeds where owner_id = target;
  delete from private.agenda_reminder_deliveries where owner_id = target;
  delete from private.offer_alert_preferences where profile_id = target;
  delete from private.registration_drafts where user_id = target;

  update public.group_memberships
  set active = false, ended_at = now(),
    ended_by = (select p.id from public.profiles p where p.id = actor)
  where profile_id = target and active;
  update public.groups set active = false where id = any(alone_groups);
  update public.group_invites set revoked_at = now()
  where created_by = target and revoked_at is null;
  update public.profiles set status = 'closed', photo_path = null, updated_at = now()
  where id = target;

  update private.account_closure_requests
  set state = 'completed', completed_at = now(), completed_by = actor, photo_paths = photos
  where id = request_ref;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (actor, 'account.closed', 'profile', target,
    jsonb_build_object('request_id', request_ref, 'groups_closed', cardinality(alone_groups)));
  -- Gera a confirmação por e-mail (modelo account_closed da fila de avisos críticos).
  insert into public.notifications (recipient_id, event_type, title, body, href)
  values (target, 'account.closed', 'Conta encerrada',
    'Concluímos o encerramento da sua conta, conforme o seu pedido.', '/suporte');

  return jsonb_build_object('user_id', target, 'photos', to_jsonb(photos), 'already_closed', false);
end;
$$;

revoke all on function public.account_closure_queue(), public.account_close(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.account_closure_queue(), public.account_close(uuid, uuid)
  to service_role;

-- Confirmação do encerramento por e-mail, pela fila de avisos críticos.
alter table public.notification_email_deliveries
  drop constraint notification_email_deliveries_template_check;
alter table public.notification_email_deliveries
  add constraint notification_email_deliveries_template_check check (template in (
    'selected', 'candidates', 'approval_pending', 'selection_declined',
    'confirmation_expired', 'approval_rejected', 'cancelled', 'registration_reviewed',
    'account_closed'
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
