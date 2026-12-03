-- Revisão independente de 10/11/2026, item 5: no mural, o aceite do substituto e a
-- decisão da coordenação ficam vinculados à versão das condições exibida.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(54);

-- 1 titular, 2 substituto, 3 aprovador, 4 outro candidato.
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
select ('c5000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'authenticated', 'authenticated',
  'termos' || n || '@test.invalid', now(), '{}', '{}'
from generate_series(1, 4) n;
insert into public.profiles (id, display_name, role, status, crm_number, crm_state, verification_valid_until)
select ('c5000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Termos ' || n,
  case when n = 3 then 'approver'::public.app_role else 'doctor'::public.app_role end,
  'approved', case when n = 3 then null else '9500' || n end, case when n = 3 then null else 'MA' end,
  now() + interval '90 days'
from generate_series(1, 4) n;
insert into public.institutions (id, name) values ('c5000000-0000-4000-8000-000000000100', 'Hospital dos Termos');
insert into public.groups (id, institution_id, name, requires_approval)
values ('c5000000-0000-4000-8000-000000000101', 'c5000000-0000-4000-8000-000000000100', 'UTI com aprovação', true);
insert into public.group_memberships (group_id, profile_id, role) values
  ('c5000000-0000-4000-8000-000000000101', 'c5000000-0000-4000-8000-000000000001', 'doctor'),
  ('c5000000-0000-4000-8000-000000000101', 'c5000000-0000-4000-8000-000000000002', 'doctor'),
  ('c5000000-0000-4000-8000-000000000101', 'c5000000-0000-4000-8000-000000000003', 'approver'),
  ('c5000000-0000-4000-8000-000000000101', 'c5000000-0000-4000-8000-000000000004', 'doctor');

create function pg_temp.person(n integer) returns uuid language sql as $$
  select ('c5000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
-- Executa o comando como a pessoa autenticada, com RLS, como a ação de servidor.
create function pg_temp.run(actor integer, command_name text, target uuid default null,
  body jsonb default '{}', command_id uuid default gen_random_uuid())
returns uuid language plpgsql as $$
declare result uuid;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.person(actor), 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.workflow_commands (id, command, target_id, payload)
  values (command_id, command_name::public.workflow_command_type, target, body)
  returning result_id into result;
  reset role;
  return result;
end;
$$;
create function pg_temp.offer(group_ref uuid, notes text) returns uuid language sql as $$
  select pg_temp.run(1, 'publish_offer', null, jsonb_strip_nulls(jsonb_build_object(
    'group_id', group_ref, 'starts_at', now() + interval '5 days',
    'ends_at', now() + interval '5 days 12 hours', 'sector', 'UTI Adulto', 'value_cents', 135000,
    'payment_due_date', (current_date + 30)::text, 'payment_terms', 'Pix', 'notes', notes,
    'owner_terms_acknowledged', true)));
$$;
create function pg_temp.selection(offer_id uuid, candidate integer) returns uuid language sql as $$
  select pg_temp.run(1, 'select_candidate', pg_temp.run(candidate, 'apply_to_offer', offer_id));
$$;
create function pg_temp.terms(substitution_id uuid) returns text language sql as $$
  select terms_sha256 from public.substitutions where id = substitution_id;
$$;
create function pg_temp.accept(actor integer, substitution_id uuid, hash text,
  command_id uuid default gen_random_uuid()) returns uuid language sql as $$
  select pg_temp.run(actor, 'confirm_substitution', substitution_id, jsonb_strip_nulls(jsonb_build_object(
    'accepted', true, 'terms_acknowledged', true, 'terms_hash', hash)), command_id);
$$;
create function pg_temp.decide(approved boolean, substitution_id uuid, hash text) returns uuid language sql as $$
  select pg_temp.run(3, 'decide_substitution', substitution_id, jsonb_strip_nulls(jsonb_build_object(
    'approved', approved, 'terms_hash', hash)));
$$;
create temp table ids (name text primary key, id uuid);
grant all on ids to public;
create function pg_temp.id(key text) returns uuid language sql as $$
  select id from ids where name = key;
$$;
create function pg_temp.sha256(value text) returns text language sql as $$
  select encode(extensions.digest(convert_to(value, 'UTF8'), 'sha256'), 'hex');
$$;

-- Termos congelados na seleção e reprodução do conteúdo exibido ----------------------
insert into ids values ('livre', pg_temp.offer(null, 'Chegar 15 min antes. Passagem de plantão na sala 3.'));
insert into ids values ('livre_sel', pg_temp.selection(pg_temp.id('livre'), 2));

select ok(pg_temp.terms(pg_temp.id('livre_sel')) ~ '^[0-9a-f]{64}$', 'selection freezes a SHA-256 of the terms');
select is((select pg_temp.sha256(terms_content_text) from public.substitutions where id = pg_temp.id('livre_sel')),
  pg_temp.terms(pg_temp.id('livre_sel')), 'the hash reproduces the stored canonical text');
select is((select terms_content_text::jsonb from public.substitutions where id = pg_temp.id('livre_sel')),
  (select terms_content from public.substitutions where id = pg_temp.id('livre_sel')),
  'the canonical text and the stored content are the same document');
select is((select terms_content->'terms' from public.substitutions where id = pg_temp.id('livre_sel')),
  (select jsonb_build_object(
    'starts_at', to_char(o.starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'ends_at', to_char(o.ends_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'sector', o.sector, 'value_cents', o.value_cents, 'payment_terms', o.payment_terms,
    'payment_due_date', to_char(o.payment_due_date, 'YYYY-MM-DD'), 'notes', o.notes)
   from public.shift_offers o where o.id = pg_temp.id('livre')),
  'frozen terms reproduce every condition shown on screen');
select is((select terms_content->'terms'->>'notes' from public.substitutions where id = pg_temp.id('livre_sel')),
  'Chegar 15 min antes. Passagem de plantão na sala 3.', 'the notes the substitute reads are part of the terms');
select ok((select terms_content->'terms'->>'payment_terms' like 'Quem repassa paga a quem assume até %'
  from public.substitutions where id = pg_temp.id('livre_sel')), 'payment terms keep the due-date sentence shown on screen');
select is((select terms_content - 'terms' - 'selected_at' from public.substitutions where id = pg_temp.id('livre_sel')),
  jsonb_build_object('document_type', 'Condições do repasse apresentadas para aceite', 'schema_version', '1.0',
    'substitution_id', pg_temp.id('livre_sel'), 'offer_id', pg_temp.id('livre'),
    'owner_id', pg_temp.person(1), 'substitute_id', pg_temp.person(2), 'group', null),
  'terms identify the selection, both parties and the absence of a group');
set local timezone = 'America/Fortaleza';
select is((select private.offer_terms_for_acceptance(o) from public.shift_offers o where o.id = pg_temp.id('livre')),
  (select terms_content->'terms' from public.substitutions where id = pg_temp.id('livre_sel')),
  'canonical instants do not depend on the session time zone');
set local timezone = 'UTC';
select throws_ok($$update public.substitutions set terms_sha256 = repeat('0', 64) where id = pg_temp.id('livre_sel')$$,
  'P0001', 'As condições registradas na seleção são imutáveis', 'frozen terms cannot be rewritten');

-- Versão A contra versão B ------------------------------------------------------------
insert into ids values ('grupo', pg_temp.offer('c5000000-0000-4000-8000-000000000101', 'Levar carimbo.'));
insert into ids values ('versao_a', pg_temp.selection(pg_temp.id('grupo'), 2));
select is((select terms_content->'group' from public.substitutions where id = pg_temp.id('versao_a')),
  jsonb_build_object('id', 'c5000000-0000-4000-8000-000000000101', 'name', 'UTI com aprovação',
    'institution_name', 'Hospital dos Termos', 'requires_approval', true),
  'group terms include the institution and the approval step shown on screen');
select lives_ok($$select pg_temp.run(2, 'confirm_substitution', pg_temp.id('versao_a'),
    jsonb_build_object('accepted', false, 'terms_hash', pg_temp.terms(pg_temp.id('versao_a'))))$$,
  'a decline carrying the displayed hash is recorded');
insert into ids values ('versao_b', pg_temp.selection(pg_temp.id('grupo'), 4));
select isnt(pg_temp.terms(pg_temp.id('versao_b')), pg_temp.terms(pg_temp.id('versao_a')),
  'a new selection is a new version with its own hash');
select throws_ok($$select pg_temp.accept(4, pg_temp.id('versao_b'), pg_temp.terms(pg_temp.id('versao_a')))$$,
  'P0001', 'A versão das condições não corresponde à registrada na seleção',
  'acceptance with the hash of version A is refused against version B');
select throws_ok($$select pg_temp.accept(4, pg_temp.id('versao_b'), null)$$,
  'P0001', 'A versão das condições não corresponde à registrada na seleção', 'acceptance without a hash is refused');
select throws_ok($$select pg_temp.run(4, 'confirm_substitution', pg_temp.id('versao_b'),
    jsonb_build_object('accepted', false, 'terms_hash', repeat('0', 64)))$$,
  'P0001', 'A versão das condições não corresponde à registrada na seleção', 'a decline naming another version is refused');
select throws_ok($$select pg_temp.run(1, 'confirm_substitution', pg_temp.id('versao_b'),
    jsonb_build_object('accepted', true, 'terms_acknowledged', true, 'terms_hash', repeat('0', 64)))$$,
  'P0001', 'Confirmação indisponível', 'only the selected substitute learns about version mismatches');
-- A oferta passa a divergir dos termos exibidos (por exemplo, escrita fora do fluxo).
update public.shift_offers set notes = 'Levar carimbo e jaleco.' where id = pg_temp.id('grupo');
select throws_ok($$select pg_temp.accept(4, pg_temp.id('versao_b'), pg_temp.terms(pg_temp.id('versao_b')))$$,
  'P0001', 'As condições do plantão mudaram depois da seleção',
  'the displayed hash no longer counts once the offer differs from it');
update public.shift_offers set notes = 'Levar carimbo.' where id = pg_temp.id('grupo');
select is((select status::text from public.substitutions where id = pg_temp.id('versao_b')),
  'pending_substitute_confirmation', 'refused acceptances leave the selection pending');
select lives_ok($$select pg_temp.accept(4, pg_temp.id('versao_b'), pg_temp.terms(pg_temp.id('versao_b')))$$,
  'acceptance with the hash of the version shown is recorded');
select is((select metadata->>'terms_sha256' from public.audit_events
    where entity_id = pg_temp.id('versao_b') and event_type = 'substitution.confirmed_by_substitute'),
  pg_temp.terms(pg_temp.id('versao_b')), 'the acceptance audit records the accepted hash when it happens');
select throws_ok($$select pg_temp.decide(true, pg_temp.id('versao_b'), pg_temp.terms(pg_temp.id('versao_a')))$$,
  'P0001', 'A versão das condições não corresponde à registrada na seleção', 'approval naming another version is refused');
select throws_ok($$select pg_temp.decide(true, pg_temp.id('versao_b'), null)$$,
  'P0001', 'A versão das condições não corresponde à registrada na seleção', 'approval without a hash is refused');
update public.shift_offers set value_cents = value_cents + 1000 where id = pg_temp.id('grupo');
select throws_ok($$select pg_temp.decide(true, pg_temp.id('versao_b'), pg_temp.terms(pg_temp.id('versao_b')))$$,
  'P0001', 'As condições do plantão mudaram depois da seleção',
  'approval is refused once the offer differs from the accepted terms');
update public.shift_offers set value_cents = value_cents - 1000 where id = pg_temp.id('grupo');
select lives_ok($$select pg_temp.decide(true, pg_temp.id('versao_b'), pg_temp.terms(pg_temp.id('versao_b')))$$,
  'approval with the accepted hash creates the agreement');

create temp table v2 as
select d.*, a.snapshot, a.id as agreement
from public.agreement_documents d join public.shift_agreements a on a.id = d.agreement_id
where a.substitution_id = pg_temp.id('versao_b');
select is((select schema_version from v2), '2.0', 'documents bound to accepted terms use version 2.0');
select is((select canonical_content->>'schema_version' from v2), '2.0', 'the canonical content states its version');
select is((select canonical_content->'accepted_terms'->>'sha256' from v2), pg_temp.terms(pg_temp.id('versao_b')),
  'the document references the accepted hash');
select is((select canonical_content->'accepted_terms'->>'canonical_text' from v2),
  (select terms_content_text from public.substitutions where id = pg_temp.id('versao_b')),
  'the document carries the exact text shown to the substitute');
select is((select snapshot->>'terms_sha256' from v2), pg_temp.terms(pg_temp.id('versao_b')),
  'the immutable agreement row references the accepted hash');
select is((select snapshot->>'notes' from v2), 'Levar carimbo.', 'the agreement keeps the notes the substitute read');
select is((select pg_temp.sha256(canonical_content_text) from v2), (select document_sha256 from v2),
  'the version 2.0 document hash verifies');
select is((select e.metadata->>'terms_sha256' from public.agreement_evidence_events e
    where e.agreement_id = (select agreement from v2) and e.event_type = 'substitute_accepted'),
  pg_temp.terms(pg_temp.id('versao_b')), 'acceptance evidence names the accepted hash');
select is((select e.metadata->>'source_audit_event_id' from public.agreement_evidence_events e
    where e.agreement_id = (select agreement from v2) and e.event_type = 'substitute_accepted'),
  (select id::text from public.audit_events
    where entity_id = pg_temp.id('versao_b') and event_type = 'substitution.confirmed_by_substitute'),
  'acceptance evidence points to the audit record written at acceptance');
select is((select e.metadata->>'terms_sha256' from public.agreement_evidence_events e
    where e.agreement_id = (select agreement from v2) and e.event_type = 'institution_approved'),
  pg_temp.terms(pg_temp.id('versao_b')), 'approval evidence names the approved hash');
select is((select e.metadata->>'schema_version' from public.agreement_evidence_events e
    where e.agreement_id = (select agreement from v2) and e.event_type = 'document_generated'),
  '2.0', 'document generation evidence states version 2.0');

-- Documento 1.0 preservado ------------------------------------------------------------
insert into ids values ('legado', pg_temp.offer(null, 'Oferta selecionada antes da versão 2.0.'));
-- Substituição criada antes desta migration: sem termos congelados.
alter table public.substitutions disable trigger freeze_substitution_terms;
insert into ids values ('legado_sel', pg_temp.selection(pg_temp.id('legado'), 2));
alter table public.substitutions enable trigger freeze_substitution_terms;
select ok((select terms_sha256 is null from public.substitutions where id = pg_temp.id('legado_sel')),
  'a selection made before this version has no frozen terms');
select throws_ok($$select pg_temp.accept(2, pg_temp.id('legado_sel'), repeat('a', 64))$$,
  'P0001', 'A versão das condições não corresponde à registrada na seleção',
  'a hash cannot be attached to a selection without frozen terms');
select lives_ok($$select pg_temp.accept(2, pg_temp.id('legado_sel'), null)$$,
  'a selection made before this version is still accepted without a hash');
create temp table v1 as
select d.*, a.snapshot, a.id as agreement
from public.agreement_documents d join public.shift_agreements a on a.id = d.agreement_id
where a.substitution_id = pg_temp.id('legado_sel');
select is((select schema_version from v1), '1.0', 'it still produces a version 1.0 document');
select is((select canonical_content->>'schema_version' from v1), '1.0', 'version 1.0 content is unchanged');
select ok((select not (canonical_content ? 'accepted_terms') from v1), 'version 1.0 has no accepted terms reference');
select is((select array_agg(k order by k) from v1, jsonb_object_keys(v1.snapshot) k),
  array['confirmed_at', 'ends_at', 'owner_id', 'payment_terms', 'sector', 'starts_at', 'substitute_id', 'value_cents'],
  'the version 1.0 agreement snapshot keeps its original keys');
select is((select e.metadata from public.agreement_evidence_events e
    where e.agreement_id = (select agreement from v1) and e.event_type = 'document_generated'),
  '{"schema_version": "1.0"}'::jsonb, 'version 1.0 document generation evidence is unchanged');
select is((select array_agg(k) from public.agreement_evidence_events e, jsonb_object_keys(e.metadata) k
    where e.agreement_id = (select agreement from v1) and e.event_type = 'substitute_accepted'),
  array['source_audit_event_at'], 'version 1.0 acceptance evidence keeps its metadata');
select is((select pg_temp.sha256(canonical_content_text) from v1), (select document_sha256 from v1),
  'the version 1.0 document hash still verifies');
select throws_ok($$update public.agreement_documents set schema_version = '2.0'
    where agreement_id = (select agreement from v1)$$,
  'P0001', 'Documentos e evidências do acordo são imutáveis', 'existing documents are never rewritten');

-- Duas confirmações concorrentes ------------------------------------------------------
-- O fluxo central bloqueia a substituição (for update): a segunda transação só segue
-- depois que a primeira termina e encontra a substituição já respondida. Em uma única
-- transação de teste, a segunda chamada reproduz esse estado.
insert into ids values ('concorrente', pg_temp.offer(null, null));
insert into ids values ('concorrente_sel', pg_temp.selection(pg_temp.id('concorrente'), 2));
insert into ids values ('primeiro_comando', gen_random_uuid());
select lives_ok($$select pg_temp.accept(2, pg_temp.id('concorrente_sel'), pg_temp.terms(pg_temp.id('concorrente_sel')),
    pg_temp.id('primeiro_comando'))$$, 'the first confirmation is recorded');
select throws_ok($$select pg_temp.accept(2, pg_temp.id('concorrente_sel'), pg_temp.terms(pg_temp.id('concorrente_sel')))$$,
  'P0001', 'Confirmação indisponível', 'a second confirmation with the same hash is refused');
select throws_ok($$select pg_temp.accept(2, pg_temp.id('concorrente_sel'), pg_temp.terms(pg_temp.id('concorrente_sel')),
    pg_temp.id('primeiro_comando'))$$,
  'P0001', 'Confirmação indisponível', 'replaying the same command records nothing new');
select is((select count(*)::int from public.shift_agreements where offer_id = pg_temp.id('concorrente')),
  1, 'concurrent confirmations create a single agreement');
select is((select count(*)::int from public.agreement_evidence_events e
    join public.shift_agreements a on a.id = e.agreement_id
    where a.offer_id = pg_temp.id('concorrente') and e.event_type = 'substitute_accepted'),
  1, 'the evidence chain holds a single acceptance');
select ok((select snapshot ? 'notes' and snapshot->'notes' = 'null'::jsonb from public.shift_agreements
    where offer_id = pg_temp.id('concorrente')), 'an offer without notes records that explicitly');
select throws_ok($$select pg_temp.decide(true, pg_temp.id('versao_b'), pg_temp.terms(pg_temp.id('versao_b')))$$,
  'P0001', 'Decisão institucional não autorizada', 'a second approval is refused');
select is((select count(*)::int from public.shift_agreements where substitution_id = pg_temp.id('versao_b')),
  1, 'concurrent approvals create a single agreement');

select * from finish();
rollback;
