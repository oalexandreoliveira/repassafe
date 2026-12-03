-- Revisão independente de 10/11/2026 (docs/reviews/revisao-independente-fable-2026-11-10.md), item 5.
-- No mural, o aceite do substituto e a decisão da coordenação ficam vinculados à versão
-- das condições que cada um viu:
--   1. a seleção congela na substituição os termos canônicos (com as observações) e o
--      SHA-256 do texto exato;
--   2. o aceite e a aprovação só valem com o mesmo hash, e enquanto a oferta ainda
--      reproduz esses termos;
--   3. o acordo e o documento final (versão 2.0) referenciam o hash, e a evidência do
--      aceite aponta o registro de auditoria gravado no instante do aceite.
-- Substituições anteriores a esta migration não têm termos congelados: seguem o fluxo
-- anterior e geram documento 1.0. Nenhum registro existente é reescrito.

alter table public.substitutions
  add column terms_content jsonb,
  add column terms_content_text text,
  add column terms_sha256 text check (terms_sha256 ~ '^[0-9a-f]{64}$'),
  add constraint substitutions_terms_complete check (
    (terms_content is null and terms_content_text is null and terms_sha256 is null)
    or (terms_content is not null and terms_content_text is not null and terms_sha256 is not null)
  );

comment on column public.substitutions.terms_content is
  'Condições apresentadas para aceite, congeladas na seleção. Nulo nas substituições anteriores a 02/12/2026.';
comment on column public.substitutions.terms_content_text is
  'Texto exato (terms_content::text) usado no hash e exibido ao substituto e à coordenação.';
comment on column public.substitutions.terms_sha256 is
  'SHA-256 de terms_content_text. O aceite e a aprovação precisam enviar este valor.';

-- Instantes canônicos em UTC: o texto não depende do fuso horário da sessão.
create function private.canonical_instant(value timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(value at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
$$;

-- Campos da oferta que entram no aceite: os mesmos exibidos em "Confirmar condições".
create function private.offer_terms_for_acceptance(offer public.shift_offers)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'starts_at', private.canonical_instant(offer.starts_at),
    'ends_at', private.canonical_instant(offer.ends_at),
    'sector', offer.sector,
    'value_cents', offer.value_cents,
    'payment_terms', offer.payment_terms,
    'payment_due_date', to_char(offer.payment_due_date, 'YYYY-MM-DD'),
    'notes', offer.notes
  );
$$;

-- A seleção (select_candidate) é o único caminho de inserção: os termos são calculados
-- aqui, nunca recebidos do cliente.
create function private.freeze_substitution_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  offer_row public.shift_offers%rowtype;
  group_terms jsonb;
begin
  select * into offer_row from public.shift_offers where id = new.offer_id;
  if not found then
    raise exception 'Oferta não encontrada';
  end if;
  select jsonb_build_object('id', g.id, 'name', g.name, 'institution_name', i.name,
      'requires_approval', g.requires_approval)
    into group_terms
  from public.groups g left join public.institutions i on i.id = g.institution_id
  where g.id = offer_row.group_id;

  new.terms_content := jsonb_build_object(
    'document_type', 'Condições do repasse apresentadas para aceite',
    'schema_version', '1.0',
    'substitution_id', new.id,
    'offer_id', new.offer_id,
    'owner_id', new.owner_id,
    'substitute_id', new.substitute_id,
    'selected_at', private.canonical_instant(new.selected_at),
    'group', group_terms,
    'terms', private.offer_terms_for_acceptance(offer_row)
  );
  new.terms_content_text := new.terms_content::text;
  new.terms_sha256 := encode(
    extensions.digest(convert_to(new.terms_content_text, 'UTF8'), 'sha256'), 'hex');
  return new;
end;
$$;

create trigger freeze_substitution_terms
before insert on public.substitutions
for each row execute function private.freeze_substitution_terms();

create function private.keep_substitution_terms()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.terms_content, new.terms_content_text, new.terms_sha256)
     is distinct from (old.terms_content, old.terms_content_text, old.terms_sha256) then
    raise exception 'As condições registradas na seleção são imutáveis';
  end if;
  return new;
end;
$$;

create trigger substitution_terms_immutable
before update on public.substitutions
for each row execute function private.keep_substitution_terms();

-- Aceite e aprovação exigem o hash exibido. Recusa e rejeição não dependem da versão,
-- mas um hash enviado precisa corresponder. Só quem pode responder recebe estas
-- mensagens; os demais seguem para a recusa genérica do fluxo central.
create or replace function private.enforce_confirmation_business_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  pending public.substitutions%rowtype;
  offer_row public.shift_offers%rowtype;
  positive boolean;
  sent_hash text := new.payload->>'terms_hash';
begin
  if new.command = 'select_candidate' then
    -- The published MVP rule fixes this window at 30 minutes. Ignore any
    -- client-supplied override before the core transition reads the payload.
    new.payload := new.payload - 'confirmation_minutes';
    return new;
  end if;
  if new.command not in ('confirm_substitution', 'decide_substitution') then
    return new;
  end if;

  if new.command = 'confirm_substitution' then
    positive := coalesce((new.payload->>'accepted')::boolean, false);
    if positive and coalesce((new.payload->>'terms_acknowledged')::boolean, false) = false then
      raise exception 'A confirmação exige aceite explícito das condições';
    end if;
  else
    positive := coalesce((new.payload->>'approved')::boolean, false);
  end if;

  select * into pending from public.substitutions where id = new.target_id;
  if not found
     or (new.command = 'confirm_substitution'
         and (pending.substitute_id <> new.actor_id
              or pending.status <> 'pending_substitute_confirmation'))
     or (new.command = 'decide_substitution'
         and (pending.status <> 'pending_institutional_approval'
              or not exists (
                select 1 from public.group_memberships gm
                where gm.group_id = pending.group_id and gm.profile_id = new.actor_id
                  and gm.active and gm.role = 'approver'))) then
    return new;
  end if;

  if (positive and pending.terms_sha256 is not null) or sent_hash is not null then
    if sent_hash is distinct from pending.terms_sha256 then
      raise exception 'A versão das condições não corresponde à registrada na seleção';
    end if;
  end if;
  if positive and pending.terms_sha256 is not null then
    select * into offer_row from public.shift_offers where id = pending.offer_id;
    if private.offer_terms_for_acceptance(offer_row) is distinct from pending.terms_content->'terms' then
      raise exception 'As condições do plantão mudaram depois da seleção';
    end if;
  end if;
  return new;
end;
$$;

-- O acordo só nasce com os termos aceitos; o instantâneo passa a carregar as
-- observações, a data-limite e o hash.
create function private.bind_agreement_accepted_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  accepted public.substitutions%rowtype;
  offer_row public.shift_offers%rowtype;
begin
  select * into accepted from public.substitutions where id = new.substitution_id;
  if not found or accepted.terms_sha256 is null then
    return new;
  end if;
  select * into offer_row from public.shift_offers where id = new.offer_id;
  if accepted.offer_id <> new.offer_id
     or private.offer_terms_for_acceptance(offer_row) is distinct from accepted.terms_content->'terms' then
    raise exception 'As condições do plantão mudaram depois da seleção';
  end if;
  new.snapshot := new.snapshot || jsonb_build_object(
    'notes', offer_row.notes,
    'payment_due_date', offer_row.payment_due_date,
    'terms_sha256', accepted.terms_sha256
  );
  return new;
end;
$$;

create trigger bind_agreement_accepted_terms
before insert on public.shift_agreements
for each row execute function private.bind_agreement_accepted_terms();

-- O registro de auditoria do aceite e da aprovação guarda, no próprio instante, o hash
-- da versão respondida.
create function private.bind_substitution_terms_to_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  registered text;
begin
  if new.event_type in ('substitution.confirmed_by_substitute', 'substitution.confirmed',
                        'substitution.approved') then
    select terms_sha256 into registered from public.substitutions where id = new.entity_id;
    if registered is not null then
      new.metadata := coalesce(new.metadata, '{}'::jsonb)
        || jsonb_build_object('terms_sha256', registered);
    end if;
  end if;
  return new;
end;
$$;

create trigger bind_substitution_terms
before insert on public.audit_events
for each row when (new.entity_type = 'substitution')
execute function private.bind_substitution_terms_to_audit();

-- Documento 2.0: referencia o hash e o texto exato das condições aceitas. Sem termos
-- congelados, o documento continua 1.0, com o mesmo conteúdo de antes.
create or replace function private.create_agreement_dossier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_name text;
  substitute_name text;
  group_name text;
  institution_name text;
  content jsonb;
  content_text text;
  prior_acceptance record;
  owner_offer_event record;
  owner_terms_found boolean := false;
  accepted public.substitutions%rowtype;
  document_version text := '1.0';
  acceptance_metadata jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Geração do acordo requer usuário autenticado';
  end if;
  select display_name into owner_name from public.profiles where id = new.owner_id;
  select display_name into substitute_name from public.profiles where id = new.substitute_id;
  select g.name, i.name into group_name, institution_name
  from public.groups g left join public.institutions i on i.id = g.institution_id
  where g.id = new.group_id;
  select * into accepted from public.substitutions where id = new.substitution_id;
  if accepted.terms_sha256 is not null then
    document_version := '2.0';
  end if;

  content := jsonb_build_object(
    'document_type', 'Registro eletrônico do acordo de repasse',
    'schema_version', document_version,
    'agreement_id', new.id,
    'substitution_id', new.substitution_id,
    'offer_id', new.offer_id,
    'parties', jsonb_build_object(
      'owner', jsonb_build_object('profile_id', new.owner_id, 'display_name', owner_name),
      'substitute', jsonb_build_object('profile_id', new.substitute_id, 'display_name', substitute_name)
    ),
    'group', case when new.group_id is null then null else jsonb_build_object(
      'id', new.group_id, 'name', group_name,
      'institution_name', institution_name) end,
    'agreement_confirmed_at', new.confirmed_at,
    'owner_offer_terms', null,
    'terms', new.snapshot
  );
  if document_version = '2.0' then
    content := content || jsonb_build_object('accepted_terms', jsonb_build_object(
      'sha256', accepted.terms_sha256,
      'canonical_text', accepted.terms_content_text
    ));
  end if;

  select ae.actor_id, ae.occurred_at, ae.id into owner_offer_event
  from public.audit_events ae
  where ae.entity_type = 'shift_offer' and ae.entity_id = new.offer_id
    and ae.event_type = 'shift_offer.terms_acknowledged'
  order by ae.occurred_at desc limit 1;
  if found then
    if owner_offer_event.actor_id = new.owner_id then
      owner_terms_found := true;
      content := jsonb_set(content, '{owner_offer_terms}', jsonb_build_object(
        'actor_id', owner_offer_event.actor_id,
        'acknowledged_at', owner_offer_event.occurred_at,
        'source_event_id', owner_offer_event.id
      ));
    end if;
  end if;

  content_text := content::text;

  insert into public.agreement_documents (
    agreement_id, schema_version, canonical_content, canonical_content_text,
    document_sha256
  ) values (
    new.id, document_version, content, content_text,
    encode(extensions.digest(convert_to(content_text, 'UTF8'), 'sha256'), 'hex')
  );

  if owner_terms_found then
      perform private.append_agreement_evidence(new.id, 'owner_terms_published',
      owner_offer_event.actor_id,
      jsonb_build_object('source_audit_event_id', owner_offer_event.id,
        'source_audit_event_at', owner_offer_event.occurred_at),
      owner_offer_event.occurred_at);
  end if;

  -- The substitute's earlier acceptance is recorded before the institutional
  -- decision for groups requiring approval. Preserve its original event time and,
  -- from version 2.0 on, the terms hash recorded in that audit event.
  select ae.id, ae.actor_id, ae.occurred_at, ae.metadata into prior_acceptance
  from public.audit_events ae
  where ae.entity_type = 'substitution' and ae.entity_id = new.substitution_id
    and ae.event_type = 'substitution.confirmed_by_substitute'
  order by ae.occurred_at desc limit 1;
  if found then
    acceptance_metadata := jsonb_build_object('source_audit_event_at', prior_acceptance.occurred_at);
    if prior_acceptance.metadata ? 'terms_sha256' then
      acceptance_metadata := acceptance_metadata || jsonb_build_object(
        'source_audit_event_id', prior_acceptance.id,
        'terms_sha256', prior_acceptance.metadata->>'terms_sha256');
    end if;
    perform private.append_agreement_evidence(new.id, 'substitute_accepted',
      prior_acceptance.actor_id, acceptance_metadata, prior_acceptance.occurred_at);
  end if;

  return new;
end;
$$;

create or replace function private.record_agreement_decision_evidence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_agreement uuid;
  mapped_type text;
  decision_metadata jsonb;
  document_version text;
begin
  if new.entity_type <> 'substitution' then return new; end if;
  mapped_type := case new.event_type
    when 'substitution.confirmed' then 'substitute_accepted'
    when 'substitution.approved' then 'institution_approved'
    else null
  end;
  if mapped_type is null then return new; end if;
  if (select auth.uid()) is null or new.actor_id is distinct from (select auth.uid()) then
    raise exception 'Evento do acordo deve corresponder à identidade autenticada';
  end if;

  select a.id into target_agreement from public.shift_agreements a
  where a.substitution_id = new.entity_id;
  if target_agreement is not null then
    decision_metadata := jsonb_build_object('source_audit_event_at', new.occurred_at);
    if new.metadata ? 'terms_sha256' then
      decision_metadata := decision_metadata || jsonb_build_object(
        'source_audit_event_id', new.id,
        'terms_sha256', new.metadata->>'terms_sha256');
    end if;
    perform private.append_agreement_evidence(target_agreement, mapped_type,
      new.actor_id, decision_metadata, new.occurred_at);
    select d.schema_version into document_version
    from public.agreement_documents d where d.agreement_id = target_agreement;
    perform private.append_agreement_evidence(target_agreement, 'document_generated',
      null, jsonb_build_object('schema_version', coalesce(document_version, '1.0')));
  end if;
  return new;
end;
$$;

revoke execute on function private.canonical_instant(timestamptz) from public, anon, authenticated;
revoke execute on function private.offer_terms_for_acceptance(public.shift_offers)
  from public, anon, authenticated;
revoke execute on function private.freeze_substitution_terms() from public, anon, authenticated;
revoke execute on function private.keep_substitution_terms() from public, anon, authenticated;
revoke execute on function private.enforce_confirmation_business_rules()
  from public, anon, authenticated;
revoke execute on function private.bind_agreement_accepted_terms() from public, anon, authenticated;
revoke execute on function private.bind_substitution_terms_to_audit()
  from public, anon, authenticated;
revoke execute on function private.create_agreement_dossier() from public, anon, authenticated;
revoke execute on function private.record_agreement_decision_evidence()
  from public, anon, authenticated;

comment on column public.agreement_documents.schema_version is
  '1.0: acordo sem vínculo técnico com a versão exibida no aceite. 2.0: accepted_terms traz o hash e o texto gerados na seleção.';
