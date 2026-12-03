-- Direitos do titular em autoatendimento (20261203180100_privacy_self_service).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- 1: titular que encerra · 2: colega com oferta aberta · 3: administração · 4: outro membro
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
select ('96300000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'authenticated', 'authenticated',
  'titular' || n || '@test.invalid', now(), '{}', '{}'
from generate_series(1, 4) n;
insert into public.profiles (id, display_name, role, status, verification_valid_until, photo_path)
select ('96300000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Pessoa ' || n,
  'doctor', 'approved', now() + interval '60 days',
  case when n = 1 then 'fotos/titular-1.jpg' end
from generate_series(1, 4) n;
insert into private.registration_drafts (user_id, civil_name, cpf, birth_date, phone, data, photo_path)
select ('96300000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Pessoa Civil ' || n,
  '9630000000' || n, '1990-01-01', '+559896300000' || n, '{"practicesMedicine":"yes"}',
  case when n = 1 then 'fotos/titular-1.jpg' end
from generate_series(1, 2) n;
insert into public.administrative_access (user_id, reason)
values ('96300000-0000-4000-8000-000000000003', 'Equipe de teste');

create function pg_temp.person(n integer) returns uuid language sql as $$
  select ('96300000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.actor(n integer) returns void language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.person(n), 'role', 'authenticated')::text, true)::text::void
$$;

-- Dados da pessoa 1: anotação na agenda, preferências, grupo de colegas sozinha e um
-- grupo institucional, convite, acordo antigo como evidência.
insert into public.agenda_entries (owner_id, request_id, request_index, kind, starts_at, ends_at, location)
values (pg_temp.person(1), gen_random_uuid(), 0, 'own', now() + interval '3 days',
  now() + interval '3 days 12 hours', 'Hospital da agenda');
insert into public.agenda_entries (owner_id, request_id, request_index, kind, starts_at, ends_at, location)
values (pg_temp.person(2), gen_random_uuid(), 0, 'own', now() + interval '3 days',
  now() + interval '3 days 12 hours', 'Agenda de outra pessoa');
insert into private.offer_alert_preferences (profile_id, sectors) values (pg_temp.person(1), '{UTI}');
insert into private.agenda_feeds (owner_id, token_hash) values (pg_temp.person(1), repeat('a', 64));
insert into public.institutions (id, name) values ('96300000-0000-4000-8000-000000000100', 'Instituição sintética');
insert into public.groups (id, institution_id, name, kind) values
  ('96300000-0000-4000-8000-000000000101', '96300000-0000-4000-8000-000000000100', 'Grupo institucional', 'institutional');
insert into public.groups (id, name, kind, created_by, requires_approval) values
  ('96300000-0000-4000-8000-000000000102', 'Colegas só da pessoa 1', 'peer', pg_temp.person(1), false),
  ('96300000-0000-4000-8000-000000000103', 'Colegas com a pessoa 4', 'peer', pg_temp.person(4), false);
insert into public.group_memberships (group_id, profile_id, role, active) values
  ('96300000-0000-4000-8000-000000000101', pg_temp.person(1), 'doctor', true),
  ('96300000-0000-4000-8000-000000000102', pg_temp.person(1), 'manager', true),
  ('96300000-0000-4000-8000-000000000103', pg_temp.person(4), 'manager', true),
  ('96300000-0000-4000-8000-000000000103', pg_temp.person(1), 'doctor', true);
insert into public.group_invites (group_id, token_hash, created_by, expires_at)
values ('96300000-0000-4000-8000-000000000102', repeat('b', 64), pg_temp.person(1), now() + interval '7 days');
insert into public.shift_offers (id, owner_id, starts_at, ends_at, sector, value_cents, payment_terms, status)
values ('96300000-0000-4000-8000-000000000201', pg_temp.person(1), now() - interval '20 days',
  now() - interval '19 days 12 hours', 'UTI antiga', 150000, 'Pix', 'closed_confirmed');

-- Acesso -------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.privacy_export()', 'execute'),
  'anonymous sessions cannot export data');
select ok(has_function_privilege('authenticated', 'public.privacy_export()', 'execute'),
  'signed-in people export their own data');
select ok(not has_function_privilege('authenticated', 'public.account_close(uuid,uuid)', 'execute'),
  'only the server concludes a closure');
select ok(not has_function_privilege('authenticated', 'public.account_closure_queue()', 'execute'),
  'only the server lists closure requests');
select ok(not has_table_privilege('authenticated', 'private.account_closure_requests', 'select'),
  'closure requests are not readable directly');

-- Exportação ----------------------------------------------------------------------------
select pg_temp.actor(1);
set local role authenticated;
select set_config('test.export', public.privacy_export()::text, true) is not null;
reset role;
create temp table export_one on commit drop as select current_setting('test.export')::jsonb as data;
select is((select data->>'formato' from export_one), 'repassafe.meus-dados.v1', 'export names its format');
select is((select data->'conta'->>'email' from export_one), 'titular1@test.invalid', 'export carries the account e-mail');
select is((select data->'cadastro'->'rascunho'->>'cpf' from export_one), '96300000001', 'export carries the registration draft');
select is((select jsonb_array_length(data->'agenda') from export_one), 1, 'export carries only the own agenda');
select is((select data->'agenda'->0->>'location' from export_one), 'Hospital da agenda', 'agenda entry content is exported');
select is((select jsonb_array_length(data->'ofertas_publicadas') from export_one), 1, 'published offers are exported');
select is((select jsonb_array_length(data->'vinculos') from export_one), 3, 'memberships are exported with group names');
select ok((select data->'perfil' ? 'verified_by' from export_one) is false, 'reviewer identity stays out of the export');
select is((select count(*)::integer from public.audit_events
  where actor_id = pg_temp.person(1) and event_type = 'privacy.data_exported'), 1, 'each export is audited');

select set_config('request.jwt.claims', '', true) is not null;
select throws_ok($$select private.privacy_export()$$, 'P0001', 'Sessão inválida',
  'export requires a signed-in person');

-- Pendências e pedido ---------------------------------------------------------------------
insert into public.shift_offers (id, owner_id, starts_at, ends_at, sector, value_cents, payment_terms, status)
values ('96300000-0000-4000-8000-000000000202', pg_temp.person(2), now() + interval '5 days',
  now() + interval '5 days 12 hours', 'Pronto-socorro', 150000, 'Pix', 'open_normal');

select pg_temp.actor(2);
set local role authenticated;
select is((public.account_closure_status()->'blockers'->0->>'kind'), 'open_offer',
  'an open offer blocks the closure request');
select is((public.account_closure_status()->'blockers'->0->>'href'),
  '/plantoes/96300000-0000-4000-8000-000000000202', 'the blocker points to where it is resolved');
select throws_ok($$select public.account_closure_request(null)$$, 'P0001',
  'Resolva as pendências antes de pedir o encerramento', 'pending commitments prevent the request');
reset role;

select pg_temp.actor(3);
set local role authenticated;
select is((public.account_closure_status()->'blockers'->0->>'kind'), 'administrative_access',
  'active administrative access blocks the closure request');
reset role;

select pg_temp.actor(1);
set local role authenticated;
select is(jsonb_array_length(public.account_closure_status()->'blockers'), 0,
  'a finished shift and a group of one do not block the closure');
select throws_ok($$select public.account_closure_request(repeat('x', 501))$$, 'P0001',
  'Use até 500 caracteres no motivo', 'the reason is limited');
select lives_ok($$select public.account_closure_request('  Mudei de área  ')$$, 'the person asks to close the account');
select is((public.account_closure_status()->'request'->>'reason'), 'Mudei de área', 'the reason is kept trimmed');
select throws_ok($$select public.account_closure_request(null)$$, 'P0001',
  'Já existe um pedido de encerramento em análise', 'only one open request at a time');
select lives_ok($$select public.account_closure_cancel()$$, 'the person cancels the request');
select ok((public.account_closure_status()->'request') = 'null'::jsonb, 'no open request after cancelling');
select throws_ok($$select public.account_closure_cancel()$$, 'P0001',
  'Nenhum pedido de encerramento em análise', 'nothing left to cancel');
select lives_ok($$select public.account_closure_request(null)$$, 'the person asks again');
reset role;

select is((select count(*)::integer from public.audit_events where actor_id = pg_temp.person(1)
  and event_type in ('account.closure_requested', 'account.closure_cancelled')), 3,
  'requests and cancellations are audited');

-- Conclusão pela administração ---------------------------------------------------------
create temp table closure_request on commit drop as
  select id from private.account_closure_requests
  where user_id = pg_temp.person(1) and state = 'requested';

select throws_ok(format($$select public.account_close(%L, %L)$$,
    (select id from closure_request), pg_temp.person(2)),
  'P0001', 'Acesso administrativo necessário', 'only active administration concludes');

-- Uma pendência nova entre o pedido e a conclusão impede o encerramento.
insert into public.shift_offers (id, owner_id, starts_at, ends_at, sector, value_cents, payment_terms, status)
values ('96300000-0000-4000-8000-000000000203', pg_temp.person(1), now() + interval '6 days',
  now() + interval '6 days 12 hours', 'UTI nova', 150000, 'Pix', 'open_normal');
select throws_ok(format($$select public.account_close(%L, %L)$$,
    (select id from closure_request), pg_temp.person(3)),
  'P0001', 'O titular tem pendências; o encerramento não foi feito', 'blockers are checked again');
update public.shift_offers set status = 'cancelled_by_owner' where id = '96300000-0000-4000-8000-000000000203';

create temp table close_result on commit drop as
  select public.account_close((select id from closure_request), pg_temp.person(3)) as data;
select is((select data->>'user_id' from close_result), pg_temp.person(1)::text, 'closure returns the account');
select is((select data->'photos' from close_result), '["fotos/titular-1.jpg"]'::jsonb,
  'closure returns the photo to remove once');

select is((select status::text from public.profiles where id = pg_temp.person(1)), 'closed', 'the profile is closed');
select is((select photo_path from public.profiles where id = pg_temp.person(1)), null, 'the photo reference is cleared');
select is((select count(*)::integer from public.agenda_entries where owner_id = pg_temp.person(1)), 0, 'agenda entries are deleted');
select is((select count(*)::integer from public.agenda_entries where owner_id = pg_temp.person(2)), 1, 'other agendas stay');
select is((select count(*)::integer from private.offer_alert_preferences where profile_id = pg_temp.person(1)), 0, 'alert preferences are deleted');
select is((select count(*)::integer from private.agenda_feeds where owner_id = pg_temp.person(1)), 0, 'the calendar link is deleted');
select is((select count(*)::integer from private.registration_drafts where user_id = pg_temp.person(1)), 0, 'the registration draft is deleted');
select is((select count(*)::integer from private.registration_drafts where user_id = pg_temp.person(2)), 1, 'other drafts stay');
select is((select count(*)::integer from public.group_memberships where profile_id = pg_temp.person(1) and active), 0, 'memberships end');
select ok(not (select active from public.groups where id = '96300000-0000-4000-8000-000000000102'), 'a group of one is closed');
select ok((select active from public.groups where id = '96300000-0000-4000-8000-000000000103'), 'a group with others stays');
select ok((select revoked_at is not null from public.group_invites where created_by = pg_temp.person(1)), 'own invites are revoked');
select is((select count(*)::integer from public.shift_offers where owner_id = pg_temp.person(1)), 2, 'offers stay as evidence');
select is((select state from private.account_closure_requests where id = (select id from closure_request)), 'completed', 'the request is completed');
select is((select count(*)::integer from public.audit_events where event_type = 'account.closed' and entity_id = pg_temp.person(1)), 1, 'the closure is audited');
select is((select template from public.notification_email_deliveries d
  join public.notifications n on n.id = d.notification_id
  where n.recipient_id = pg_temp.person(1) and n.event_type = 'account.closed'), 'account_closed',
  'the confirmation e-mail is queued');

create temp table close_again on commit drop as
  select public.account_close((select id from closure_request), pg_temp.person(3)) as data;
select ok((select (data->>'already_closed')::boolean from close_again), 'concluding again is harmless');
select is((select data->'photos' from close_again), '["fotos/titular-1.jpg"]'::jsonb,
  'concluding again retries the photo removal');

select pg_temp.actor(1);
set local role authenticated;
select throws_ok($$select public.account_closure_request(null)$$, 'P0001', 'A conta já foi encerrada',
  'a closed account cannot ask again');
reset role;

select is(jsonb_array_length(public.account_closure_queue()), 1, 'the queue lists the completed request');

select * from finish();
rollback;
