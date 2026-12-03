-- Agenda sincronizada (20261203160000_agenda_feed).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();

-- 1: médico com link · 2: colega · 3: aprovadora sem atuação médica
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select ('96100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'authenticated','authenticated','feed'||n||'@test.invalid',now(),'{}','{}' from generate_series(1,3) n;
insert into public.profiles(id,display_name,role,status,crm_number,crm_state,verification_valid_until) values
  ('96100000-0000-4000-8000-000000000001','Feed dono','doctor','approved','961001','MA',now()+interval '300 days'),
  ('96100000-0000-4000-8000-000000000002','Feed colega','doctor','approved','961002','MA',now()+interval '300 days'),
  ('96100000-0000-4000-8000-000000000003','Feed aprovadora','approver','approved',null,null,null);

create function pg_temp.person(n integer) returns uuid language sql as $$
  select ('96100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.actor(n integer) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.person(n),'role','authenticated')::text,true)::text::void;
$$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'America/Fortaleza')::date $$;
create function pg_temp.entry(kind text, days integer) returns jsonb language sql as $$
  select jsonb_build_object('kind',kind,'location','Hospital sintético','sector','UTI','value_cents',200000,
    'counterparty','Colega sintético','notes','Observação privada',
    'shifts',jsonb_build_array(jsonb_build_object(
      'starts_at',((pg_temp.today()+days)::text||'T19:00:00-03:00')::timestamptz,
      'ends_at',((pg_temp.today()+days+1)::text||'T07:00:00-03:00')::timestamptz)));
$$;
create function pg_temp.hash(token text) returns text language sql as $$
  select encode(sha256(convert_to(token,'UTF8')),'hex')
$$;
create function pg_temp.feed(token text) returns jsonb language sql as $$
  select public.agenda_feed_events(pg_temp.hash(token))
$$;
create function pg_temp.kind_of(token text, prefix text) returns text language sql as $$
  select item->>'kind' from jsonb_array_elements(pg_temp.feed(token)->'events') item
  where item->>'uid' like prefix || '%' limit 1
$$;

-- Acesso ------------------------------------------------------------------------------
select ok(not has_function_privilege('anon','public.agenda_feed_issue(text)','execute'),'anonymous sessions cannot create a link');
select ok(not has_function_privilege('authenticated','public.agenda_feed_events(text)','execute'),'clients cannot read a feed by hash');
select ok(has_function_privilege('service_role','public.agenda_feed_events(text)','execute'),'the server reads the feed');
select ok(not has_table_privilege('service_role','private.agenda_feeds','select,insert,update,delete'),'the server does not touch the token table');

-- Fixtures da agenda ---------------------------------------------------------------------
select pg_temp.actor(1);
set local role authenticated;
select set_config('test.own',(public.agenda_command(gen_random_uuid(),'create',null,pg_temp.entry('own',10))->'ids'->>0),true);
select set_config('test.took',(public.agenda_command(gen_random_uuid(),'create',null,pg_temp.entry('took',20))->'ids'->>0),true);
select set_config('test.handed',(public.agenda_command(gen_random_uuid(),'create',null,pg_temp.entry('own',30))->'ids'->>0),true);
select set_config('test.old',(public.agenda_command(gen_random_uuid(),'create',null,pg_temp.entry('own',-60))->'ids'->>0),true);
reset role;

-- Mural: 2 → 1 assumido; 2 → 1 cancelado; 1 → 2 repassado sem anotação; 1 → 2 repassado pela agenda
insert into public.shift_offers(id,owner_id,starts_at,ends_at,sector,value_cents,payment_terms,status) values
  ('96100000-0000-4000-8000-000000000101',pg_temp.person(2),now()+interval '40 days',now()+interval '40 days 12 hours','Emergência',150000,'Pix','closed_confirmed'),
  ('96100000-0000-4000-8000-000000000102',pg_temp.person(2),now()+interval '41 days',now()+interval '41 days 12 hours','Emergência',150000,'Pix','closed_confirmed'),
  ('96100000-0000-4000-8000-000000000103',pg_temp.person(1),now()+interval '42 days',now()+interval '42 days 12 hours','Clínica',150000,'Pix','closed_confirmed'),
  ('96100000-0000-4000-8000-000000000104',pg_temp.person(1),(pg_temp.today()+30)::text::timestamptz,(pg_temp.today()+31)::text::timestamptz,'UTI',150000,'Pix','open_normal');

select pg_temp.actor(1);
set local role authenticated;
select lives_ok($$select public.agenda_link_handover(current_setting('test.handed')::uuid,'96100000-0000-4000-8000-000000000104')$$,'owner links the entry to the published offer');
reset role;

insert into public.shift_applications(id,offer_id,candidate_id,candidate_display_name) values
  ('96100000-0000-4000-8000-000000000201','96100000-0000-4000-8000-000000000101',pg_temp.person(1),'Feed dono'),
  ('96100000-0000-4000-8000-000000000202','96100000-0000-4000-8000-000000000102',pg_temp.person(1),'Feed dono'),
  ('96100000-0000-4000-8000-000000000203','96100000-0000-4000-8000-000000000103',pg_temp.person(2),'Feed colega'),
  ('96100000-0000-4000-8000-000000000204','96100000-0000-4000-8000-000000000104',pg_temp.person(2),'Feed colega');
insert into public.substitutions(id,offer_id,application_id,owner_id,substitute_id,status,confirmation_deadline) values
  ('96100000-0000-4000-8000-000000000301','96100000-0000-4000-8000-000000000101','96100000-0000-4000-8000-000000000201',pg_temp.person(2),pg_temp.person(1),'confirmed',now()),
  ('96100000-0000-4000-8000-000000000302','96100000-0000-4000-8000-000000000102','96100000-0000-4000-8000-000000000202',pg_temp.person(2),pg_temp.person(1),'cancelled',now()),
  ('96100000-0000-4000-8000-000000000303','96100000-0000-4000-8000-000000000103','96100000-0000-4000-8000-000000000203',pg_temp.person(1),pg_temp.person(2),'confirmed',now()),
  ('96100000-0000-4000-8000-000000000304','96100000-0000-4000-8000-000000000104','96100000-0000-4000-8000-000000000204',pg_temp.person(1),pg_temp.person(2),'confirmed',now());
update public.shift_offers set status='closed_confirmed' where id='96100000-0000-4000-8000-000000000104';
insert into public.shift_agreements(id,substitution_id,offer_id,owner_id,substitute_id,snapshot)
select ('96100000-0000-4000-8000-00000000040'||n)::uuid,('96100000-0000-4000-8000-00000000030'||n)::uuid,('96100000-0000-4000-8000-00000000010'||n)::uuid,
  case when n in (3,4) then pg_temp.person(1) else pg_temp.person(2) end,
  case when n in (3,4) then pg_temp.person(2) else pg_temp.person(1) end,
  jsonb_build_object('starts_at',now()+(39+n)*interval '1 day','ends_at',now()+(39+n)*interval '1 day'+interval '12 hours',
    'sector',case when n=3 then 'Clínica' else 'Emergência' end,'value_cents',150000)
from generate_series(1,4) n;

-- Criar, ler, trocar e desativar ----------------------------------------------------------
select pg_temp.actor(3);
set local role authenticated;
select throws_ok($$select public.agenda_feed_issue(repeat('a',64))$$,'P0001','Agenda indisponível','an approver without medical practice has no agenda link');
reset role;

select pg_temp.actor(1);
set local role authenticated;
select throws_ok($$select public.agenda_feed_issue('nao-e-hash')$$,'P0001','Código do link inválido','malformed hash is rejected');
select lives_ok($$select public.agenda_feed_issue(pg_temp.hash('primeiro'))$$,'doctor creates the link');
select is((select count(*)::int from public.agenda_feed_status()),1,'owner sees the active link');
select ok((select last_accessed_at is null from public.agenda_feed_status()),'new link was not read yet');
reset role;

select is(pg_temp.feed('desconhecido')->>'found','false','unknown code finds nothing');
select is(pg_temp.feed('primeiro')->>'found','true','the code finds the agenda');
select ok((select last_accessed_at is not null from private.agenda_feeds where owner_id=pg_temp.person(1)),'reading records the last access');

-- Conteúdo ---------------------------------------------------------------------------------
select is(pg_temp.kind_of('primeiro','personal-'||current_setting('test.own')),'own','own entry is a shift');
select is(pg_temp.kind_of('primeiro','personal-'||current_setting('test.took')),'took','taken entry is a taken shift');
select is(pg_temp.kind_of('primeiro','personal-'||current_setting('test.handed')),'passed','entry handed over through the app shows as passed');
select is(pg_temp.kind_of('primeiro','mural-96100000-0000-4000-8000-000000000401'),'took','mural agreement taken by the owner of the link');
select is(pg_temp.kind_of('primeiro','mural-96100000-0000-4000-8000-000000000403'),'passed','mural agreement passed by the owner of the link');
select ok(pg_temp.kind_of('primeiro','mural-96100000-0000-4000-8000-000000000402') is null,'cancelled repasse is left out');
select ok(pg_temp.kind_of('primeiro','mural-96100000-0000-4000-8000-000000000404') is null,'record already shown inside the handed-over entry is not repeated');
select ok(pg_temp.kind_of('primeiro','personal-'||current_setting('test.old')) is null,'shifts older than 30 days are left out');
select is((select title from jsonb_to_recordset(pg_temp.feed('primeiro')->'events') as t(uid text,title text)
  where uid='mural-96100000-0000-4000-8000-000000000403'),'Clínica · Oferta livre','free offer title uses sector and "Oferta livre"');
select is((select array_agg(distinct key order by key) from jsonb_array_elements(pg_temp.feed('primeiro')->'events') item, jsonb_object_keys(item) key),
  array['ends_at','kind','location','path','starts_at','title','uid'],'events carry only title, place, times, kind and link');
select ok(pg_temp.feed('primeiro')::text not like '%200000%' and pg_temp.feed('primeiro')::text not like '%Colega sintético%'
  and pg_temp.feed('primeiro')::text not like '%Observação privada%','no values, names or notes leave the app');
select ok((select bool_and(item->>'path' like '/%') from jsonb_array_elements(pg_temp.feed('primeiro')->'events') item),'every event links back into the app');

-- Trocar o link desativa o anterior.
select pg_temp.actor(1);
set local role authenticated;
select lives_ok($$select public.agenda_feed_issue(pg_temp.hash('segundo'))$$,'owner generates a new link');
select ok((select last_accessed_at is null from public.agenda_feed_status()),'a new link starts unread');
reset role;
select is(pg_temp.feed('primeiro')->>'found','false','the previous link stops working');
select is(pg_temp.feed('segundo')->>'found','true','the new link works');

-- Conta sem agenda deixa de servir o link.
update public.profiles set status='suspended' where id=pg_temp.person(1);
select is(pg_temp.feed('segundo')->>'found','false','suspended account serves nothing');
update public.profiles set status='approved' where id=pg_temp.person(1);

-- Colega não vê nem desativa o link alheio.
select pg_temp.actor(2);
set local role authenticated;
select is((select count(*)::int from public.agenda_feed_status()),0,'colleague sees no link');
select public.agenda_feed_revoke();
reset role;
select is(pg_temp.feed('segundo')->>'found','true','colleague cannot revoke someone else''s link');

select pg_temp.actor(1);
set local role authenticated;
select lives_ok($$select public.agenda_feed_revoke()$$,'owner deactivates the link');
select is((select count(*)::int from public.agenda_feed_status()),0,'no active link after deactivation');
reset role;
select is(pg_temp.feed('segundo')->>'found','false','deactivated link serves nothing');

select * from finish();
rollback;
