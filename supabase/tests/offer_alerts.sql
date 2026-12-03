-- Alertas de plantões por preferência (20261203170000_offer_alerts).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- 1: titular que publica · 2..11: médicos com preferências diferentes · 12: aprovadora
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
select ('96200000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'authenticated', 'authenticated',
  'alerta' || n || '@test.invalid', now(), '{}', '{}'
from generate_series(1, 12) n;
insert into public.profiles (id, display_name, role, status, verification_valid_until)
select ('96200000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Pessoa ' || n,
  case when n = 12 then 'approver'::public.app_role else 'doctor'::public.app_role end,
  'approved', case when n = 12 then null else now() + interval '60 days' end
from generate_series(1, 12) n;

create function pg_temp.person(n integer) returns uuid language sql as $$
  select ('96200000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.actor(n integer) returns void language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.person(n), 'role', 'authenticated')::text, true)::text::void
$$;
-- Plantão noturno daqui a 5 dias, 19h em Fortaleza.
create function pg_temp.start_at() returns timestamptz language sql as $$
  select (((now() at time zone 'America/Fortaleza')::date + 5)::text || 'T19:00:00-03:00')::timestamptz
$$;
create function pg_temp.dow() returns smallint language sql as $$
  select extract(dow from pg_temp.start_at() at time zone 'America/Fortaleza')::smallint
$$;
create function pg_temp.save(n integer, prefs jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.actor(n);
  set local role authenticated;
  perform public.offer_alerts_save(
    coalesce((prefs->>'enabled')::boolean, true),
    coalesce(array(select jsonb_array_elements_text(prefs->'sectors')), '{}'),
    coalesce(array(select jsonb_array_elements_text(prefs->'periods')), '{}'),
    coalesce(array(select (jsonb_array_elements_text(prefs->'weekdays'))::smallint), '{}'),
    (prefs->>'min')::integer,
    coalesce((prefs->>'emergency')::boolean, false));
  reset role;
end;
$$;

-- Acesso -------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.offer_alerts_save(boolean,text[],text[],smallint[],integer,boolean)', 'execute'),
  'anonymous sessions cannot save alerts');
select ok(not has_table_privilege('service_role', 'private.offer_alert_preferences', 'select,insert,update,delete'),
  'the server does not read alert preferences directly');

select pg_temp.actor(12);
set local role authenticated;
select throws_ok($$select public.offer_alerts_save(true, '{}', '{}', '{}', null, false)$$,
  'P0001', 'Avisos de plantões indisponíveis', 'only doctors keep offer alert preferences');
reset role;

select pg_temp.actor(2);
set local role authenticated;
select throws_ok($$select public.offer_alerts_save(true, array['a','b','c','d','e','f','g','h','i','j','k'], '{}', '{}', null, false)$$,
  'P0001', 'Use até 10 setores com até 60 caracteres', 'at most ten sectors');
select throws_ok($$select public.offer_alerts_save(true, '{}', array['tarde'], '{}', null, false)$$,
  '23514', null, 'unknown period is rejected');
select throws_ok($$select public.offer_alerts_save(true, '{}', '{}', array[7]::smallint[], null, false)$$,
  '23514', null, 'unknown weekday is rejected');
reset role;

-- Preferências ----------------------------------------------------------------------------
-- 2: sem preferências salvas
select pg_temp.save(3, '{"enabled": false}');
select pg_temp.save(4, '{"sectors": [" uti ", "UTI", ""]}');
select pg_temp.save(5, '{"sectors": ["Pediatria"]}');
select pg_temp.save(6, '{"periods": ["night"]}');
select pg_temp.save(7, '{"periods": ["day"]}');
select pg_temp.save(8, jsonb_build_object('weekdays', jsonb_build_array(pg_temp.dow())));
select pg_temp.save(9, jsonb_build_object('weekdays', jsonb_build_array((pg_temp.dow() + 1) % 7)));
select pg_temp.save(10, '{"min": 200000}');
select pg_temp.save(11, '{"min": 100000, "emergency": true}');

select pg_temp.actor(4);
set local role authenticated;
select is((select sectors from public.offer_alerts_read()), array['uti'],
  'sectors are trimmed, deduplicated regardless of case and empty ones dropped');
reset role;
select pg_temp.actor(2);
set local role authenticated;
select is((select count(*)::int from public.offer_alerts_read()), 0, 'a person without preferences reads nothing');
reset role;

-- Oferta livre normal: UTI Adulto, noturna, R$ 1.500,00
select pg_temp.actor(1);
set local role authenticated;
insert into public.workflow_commands (id, command, payload) values ('96200000-0000-4000-8000-000000000100', 'publish_offer',
  jsonb_build_object('starts_at', pg_temp.start_at(), 'ends_at', pg_temp.start_at() + interval '12 hours',
    'sector', 'UTI Adulto', 'value_cents', 150000, 'payment_due_date', (current_date + 40)::text,
    'payment_terms', '30 dias', 'notes', 'Oferta livre', 'owner_terms_acknowledged', true));
reset role;
select ok((select result_id is not null from public.workflow_commands where id = '96200000-0000-4000-8000-000000000100'),
  'free offer is published');

create function pg_temp.notified(n integer) returns boolean language sql as $$
  select exists (select 1 from public.notifications
    where recipient_id = pg_temp.person(n) and event_type = 'offer.published'
      and href = '/plantoes/' || (select result_id from public.workflow_commands where id = '96200000-0000-4000-8000-000000000100'))
$$;

select ok(pg_temp.notified(2), 'no preferences: every offer alert, as before');
select ok(not pg_temp.notified(3), 'alerts turned off: no offer alert');
select ok(pg_temp.notified(4), 'sector word contained in the offer sector, any case');
select ok(not pg_temp.notified(5), 'other sector: no alert');
select ok(pg_temp.notified(6), 'night shift matches the night period');
select ok(not pg_temp.notified(7), 'night shift does not match the day period');
select ok(pg_temp.notified(8), 'weekday of the shift matches');
select ok(not pg_temp.notified(9), 'other weekday: no alert');
select ok(not pg_temp.notified(10), 'value below the minimum: no alert');
select ok(not pg_temp.notified(11), 'emergency only: a normal offer gives no alert');
select ok(not pg_temp.notified(12), 'approver without medical practice is still not alerted');
select ok(not pg_temp.notified(1), 'publisher is not alerted');

-- Desligar e religar mantém a regra.
select pg_temp.save(3, '{"enabled": true}');
select ok(private.offer_alert_matches(pg_temp.person(3),
  (select result_id from public.workflow_commands where id = '96200000-0000-4000-8000-000000000100')),
  'turning alerts back on matches again');

select * from finish();
rollback;
