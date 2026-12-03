-- Itens 8 e 11 da revisão independente de 10/11/2026 e o aviso de oferta livre.
-- O item 10 está em external_agreements.sql.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
select ('b2000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'authenticated', 'authenticated',
  'pessoa' || n || '@minor-items.test', now(), '{}', '{}'
from generate_series(1, 6) n;
insert into public.profiles (id, display_name, role, status, verification_valid_until) values
  ('b2000000-0000-4000-8000-000000000001', 'Titular', 'doctor', 'approved', now() + interval '60 days'),
  ('b2000000-0000-4000-8000-000000000002', 'Substituto em revalidação', 'doctor', 'approved', now() - interval '1 day'),
  ('b2000000-0000-4000-8000-000000000003', 'Substituto suspenso', 'doctor', 'approved', now() + interval '60 days'),
  ('b2000000-0000-4000-8000-000000000004', 'Médica vigente', 'doctor', 'approved', now() + interval '60 days'),
  ('b2000000-0000-4000-8000-000000000005', 'Médico vencido', 'doctor', 'approved', now() - interval '1 day'),
  ('b2000000-0000-4000-8000-000000000006', 'Aprovadora sem atuação médica', 'approver', 'approved', null);

create function pg_temp.person(n integer) returns uuid language sql as $$
  select ('b2000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.actor(n integer) returns void language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.person(n), 'role', 'authenticated', 'aal', 'aal1')::text, true)::text::void
$$;

-- Item 8: parte em revalidação encerra; suspensa não ----------------------------------
insert into public.shift_offers (id, owner_id, starts_at, ends_at, sector, value_cents, payment_terms, status) values
  ('b2000000-0000-4000-8000-000000000010', pg_temp.person(1), now() - interval '13 hours', now() - interval '1 hour', 'Emergência', 10000, 'Transferência', 'closed_confirmed'),
  ('b2000000-0000-4000-8000-000000000020', pg_temp.person(1), now() - interval '13 hours', now() - interval '1 hour', 'Emergência', 10000, 'Transferência', 'closed_confirmed');
insert into public.shift_applications (id, offer_id, candidate_id, candidate_display_name) values
  ('b2000000-0000-4000-8000-000000000011', 'b2000000-0000-4000-8000-000000000010', pg_temp.person(2), 'Substituto em revalidação'),
  ('b2000000-0000-4000-8000-000000000021', 'b2000000-0000-4000-8000-000000000020', pg_temp.person(3), 'Substituto suspenso');
insert into public.substitutions (id, offer_id, application_id, owner_id, substitute_id, status, confirmation_deadline) values
  ('b2000000-0000-4000-8000-000000000012', 'b2000000-0000-4000-8000-000000000010', 'b2000000-0000-4000-8000-000000000011', pg_temp.person(1), pg_temp.person(2), 'confirmed', now()),
  ('b2000000-0000-4000-8000-000000000022', 'b2000000-0000-4000-8000-000000000020', 'b2000000-0000-4000-8000-000000000021', pg_temp.person(1), pg_temp.person(3), 'confirmed', now());

-- Validade vencida e cadastro reenviado para revalidação (perfil volta a pendente).
update public.profiles set status = 'pending' where id = pg_temp.person(2);
update public.profiles set status = 'suspended' where id = pg_temp.person(3);

select pg_temp.actor(2);
set local role authenticated;
select lives_ok($sql$insert into public.closure_commands (id, command, target_id, payload)
  values (gen_random_uuid(), 'report_completion', 'b2000000-0000-4000-8000-000000000012', '{}')$sql$,
  'party under revalidation registers completion of an agreed shift');
reset role;
select is((select count(*)::int from public.shift_completions where substitution_id = 'b2000000-0000-4000-8000-000000000012'), 1,
  'completion is recorded');

select pg_temp.actor(3);
set local role authenticated;
select throws_ok($sql$insert into public.closure_commands (id, command, target_id, payload)
  values (gen_random_uuid(), 'report_completion', 'b2000000-0000-4000-8000-000000000022', '{}')$sql$,
  'P0001', 'O perfil precisa estar aprovado', 'suspended party cannot register completion');
reset role;

select pg_temp.actor(2);
set local role authenticated;
select throws_ok($sql$insert into public.workflow_commands (id, command, payload) values (gen_random_uuid(), 'apply_to_offer', '{}')$sql$,
  'P0001', null, 'party under revalidation still cannot take new commitments');
reset role;

-- Aviso de oferta livre: só médicos que podem se candidatar ----------------------------
select pg_temp.actor(1);
set local role authenticated;
insert into public.workflow_commands (id, command, payload) values ('b2000000-0000-4000-8000-000000000030', 'publish_offer',
  jsonb_build_object('starts_at', now() + interval '5 days', 'ends_at', now() + interval '5 days 12 hours',
    'sector', 'UTI', 'value_cents', 120000, 'payment_due_date', (current_date + 40)::text,
    'payment_terms', '30 dias', 'notes', 'Oferta livre', 'owner_terms_acknowledged', true));
reset role;
select ok((select result_id is not null from public.workflow_commands where id = 'b2000000-0000-4000-8000-000000000030'),
  'free offer is published');
create function pg_temp.offer_notified(n integer) returns boolean language sql as $$
  select exists (select 1 from public.notifications
    where recipient_id = pg_temp.person(n) and event_type = 'offer.published'
      and href = '/plantoes/' || (select result_id from public.workflow_commands where id = 'b2000000-0000-4000-8000-000000000030'))
$$;
select ok(pg_temp.offer_notified(4), 'doctor with current verification is notified');
select ok(not pg_temp.offer_notified(5), 'doctor with expired verification is not notified');
select ok(not pg_temp.offer_notified(6), 'approver without medical practice is not notified');
select ok(not pg_temp.offer_notified(1), 'publisher is not notified');

-- Item 11: limite de publicações por hora também pela API --------------------------------
set local session_replication_role = replica;
insert into public.workflow_commands (id, actor_id, command, payload, created_at)
select gen_random_uuid(), pg_temp.person(4), 'publish_offer', '{}', now() - interval '10 minutes'
from generate_series(1, 30);
insert into public.workflow_commands (id, actor_id, command, payload, created_at)
select gen_random_uuid(), pg_temp.person(1), 'publish_offer', '{}', now() - interval '2 hours'
from generate_series(1, 30);
set local session_replication_role = origin;

select pg_temp.actor(4);
set local role authenticated;
select throws_ok($sql$insert into public.workflow_commands (id, command, payload) values (gen_random_uuid(), 'publish_offer',
  jsonb_build_object('starts_at', now() + interval '6 days', 'ends_at', now() + interval '6 days 12 hours',
    'sector', 'UTI', 'value_cents', 120000, 'payment_due_date', (current_date + 40)::text,
    'payment_terms', '30 dias', 'notes', 'Excesso', 'owner_terms_acknowledged', true))$sql$,
  'P0001', 'Limite de publicações por hora atingido', 'the 31st publication within an hour is refused');
reset role;

select pg_temp.actor(1);
set local role authenticated;
select lives_ok($sql$insert into public.workflow_commands (id, command, payload) values (gen_random_uuid(), 'publish_offer',
  jsonb_build_object('starts_at', now() + interval '6 days', 'ends_at', now() + interval '6 days 12 hours',
    'sector', 'UTI', 'value_cents', 120000, 'payment_due_date', (current_date + 40)::text,
    'payment_terms', '30 dias', 'notes', 'Fora da janela', 'owner_terms_acknowledged', true))$sql$,
  'publications older than an hour do not count');
reset role;

select * from finish();
rollback;
