-- Pedido de grupo institucional pelo coordenador (20261203190000_institutional_group_requests).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- 1: médico coordenador · 2: aprovador sem atuação médica · 3: médico com verificação
-- vencida · 4: cadastro pendente · 5: administração · 6: médico com acesso administrativo
-- · 7: médico que encerra a conta · 8: médico no limite mensal
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
select ('96400000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'authenticated', 'authenticated',
  'coordena' || n || '@test.invalid', now(), '{}', '{}'
from generate_series(1, 8) n;
insert into public.profiles (id, display_name, role, status, verification_valid_until)
select ('96400000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Pessoa ' || n,
  (case when n = 2 then 'approver' else 'doctor' end)::public.app_role,
  (case when n = 4 then 'pending' else 'approved' end)::public.profile_status,
  case when n = 2 then null when n = 3 then now() - interval '1 day' else now() + interval '60 days' end
from generate_series(1, 8) n
where n <> 5;
insert into public.administrative_access (user_id, reason) values
  ('96400000-0000-4000-8000-000000000005', 'Equipe de teste'),
  ('96400000-0000-4000-8000-000000000006', 'Equipe de teste');
insert into public.institutions (id, name) values
  ('96400000-0000-4000-8000-000000000100', 'Hospital Existente');

create function pg_temp.person(n integer) returns uuid language sql as $$
  select ('96400000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.actor(n integer) returns void language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.person(n), 'role', 'authenticated')::text, true)::text::void
$$;
create function pg_temp.request(institution text, group_name text, uf text default 'CE')
returns jsonb language sql as $$
  select jsonb_build_object(
    'institution_name', institution, 'city', 'Fortaleza', 'uf', uf, 'group_name', group_name,
    'requester_function', 'Coordenação da escala', 'institutional_contact', 'rh@hospital.test',
    'requires_approval', true, 'notes', null)
$$;

-- Acesso -------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.group_request_submit(jsonb)', 'execute'),
  'anonymous sessions cannot ask for a group');
select ok(has_function_privilege('authenticated', 'public.group_request_submit(jsonb)', 'execute'),
  'signed-in people ask for a group');
select ok(has_function_privilege('authenticated', 'public.group_request_context()', 'execute'),
  'signed-in people read their own requests');
select ok(not has_function_privilege('authenticated', 'public.group_request_queue()', 'execute'),
  'only the server lists the request queue');
select ok(not has_function_privilege('authenticated',
  'public.group_request_approve(uuid,uuid,uuid,text,text,boolean)', 'execute'),
  'only the server approves a request');
select ok(not has_function_privilege('authenticated', 'public.group_request_reject(uuid,uuid,text)', 'execute'),
  'only the server rejects a request');
select ok(has_function_privilege('service_role', 'public.group_request_queue()', 'execute'),
  'the server lists the request queue');
select ok(not has_table_privilege('authenticated', 'private.group_requests', 'select'),
  'group requests are not readable directly');
select ok(not has_table_privilege('service_role', 'private.group_requests', 'select'),
  'the server reads requests only through the queue');

-- Quem pode pedir ------------------------------------------------------------------------
select pg_temp.actor(1);
set local role authenticated;
select ok((public.group_request_context()->>'eligible')::boolean, 'an approved doctor may ask');
select is(jsonb_array_length(public.group_request_context()->'requests'), 0, 'no requests yet');
reset role;

select pg_temp.actor(2);
set local role authenticated;
select ok((public.group_request_context()->>'eligible')::boolean,
  'an approver without medical practice may ask');
reset role;

select pg_temp.actor(3);
set local role authenticated;
select ok(not (public.group_request_context()->>'eligible')::boolean,
  'an expired verification may not ask');
select throws_ok($$select public.group_request_submit(jsonb_build_object(
    'institution_name', 'Hospital Vencido', 'city', 'Fortaleza', 'uf', 'CE',
    'group_name', 'Emergência', 'requester_function', 'Coordenação',
    'institutional_contact', 'rh@hospital.test', 'requires_approval', true))$$,
  'P0001', 'Seu cadastro precisa estar aprovado e vigente para pedir um grupo',
  'the database refuses a request from an expired verification');
reset role;

select pg_temp.actor(4);
set local role authenticated;
select ok(not (public.group_request_context()->>'eligible')::boolean, 'a pending registration may not ask');
reset role;

select set_config('request.jwt.claims', '', true) is not null;
select throws_ok($$select private.group_request_context()$$, 'P0001', 'Sessão inválida',
  'reading requests needs a signed-in person');

-- Pedido -------------------------------------------------------------------------------
select set_config('test.payload', jsonb_build_object(
  'institution_name', '  Hospital   Novo  ', 'city', ' Fortaleza ', 'uf', 'ce',
  'group_name', ' Emergência   adulto ', 'requester_function', 'Coordenador da escala',
  'institutional_contact', '(85) 3000-0000', 'requires_approval', false,
  'notes', '  Escala com 12 médicos  ')::text, true) is not null;
select set_config('test.dup', pg_temp.request('hospital novo', 'emergência ADULTO')::text, true) is not null;
select set_config('test.short', pg_temp.request('Hospital Novo', 'UT')::text, true) is not null;
select set_config('test.second', pg_temp.request('Hospital Novo', 'UTI adulto')::text, true) is not null;
select set_config('test.third', pg_temp.request('Hospital Existente', 'Centro cirúrgico')::text, true) is not null;
select set_config('test.fourth', pg_temp.request('Hospital Existente', 'Pediatria')::text, true) is not null;
select set_config('test.long_notes', (pg_temp.request('Hospital Existente', 'Obstetrícia')
  || jsonb_build_object('notes', repeat('x', 501)))::text, true) is not null;

select pg_temp.actor(1);
set local role authenticated;
select lives_ok($$select public.group_request_submit(current_setting('test.payload')::jsonb)$$,
  'the coordinator asks for a group');
select throws_ok($$select public.group_request_submit(current_setting('test.dup')::jsonb)$$,
  'P0001', 'Já existe um pedido em análise para este grupo',
  'the same group cannot be asked twice while in analysis');
select throws_ok($$select public.group_request_submit(current_setting('test.short')::jsonb)$$,
  '23514', null, 'the group name needs at least 3 characters');
select throws_ok($$select public.group_request_submit(current_setting('test.long_notes')::jsonb)$$,
  '23514', null, 'notes are limited to 500 characters');
select lives_ok($$select public.group_request_submit(current_setting('test.second')::jsonb)$$,
  'a second request');
select lives_ok($$select public.group_request_submit(current_setting('test.third')::jsonb)$$,
  'a third request');
select throws_ok($$select public.group_request_submit(current_setting('test.fourth')::jsonb)$$,
  'P0001', 'Você já tem 3 pedidos em análise', 'at most 3 requests in analysis');
select is(jsonb_array_length(public.group_request_context()->'requests'), 3,
  'the person sees the own requests');
reset role;

create temp table first_request on commit drop as
  select * from private.group_requests
  where requester_id = pg_temp.person(1) and group_name = 'Emergência adulto';
select is((select institution_name from first_request), 'Hospital Novo', 'spaces are normalized');
select is((select uf from first_request), 'CE', 'the state is kept in capitals');
select is((select city from first_request), 'Fortaleza', 'the city is trimmed');
select is((select notes from first_request), 'Escala com 12 médicos', 'notes are trimmed');
select ok(not (select requires_approval from first_request), 'the approval choice is kept');
select is((select count(*)::integer from public.audit_events
  where actor_id = pg_temp.person(1) and event_type = 'group_request.submitted'), 3,
  'each request is audited');

-- Cancelamento --------------------------------------------------------------------------
select set_config('test.second_id', (select id::text from private.group_requests
  where requester_id = pg_temp.person(1) and group_name = 'UTI adulto'), true) is not null;
select pg_temp.actor(2);
set local role authenticated;
select throws_ok($$select public.group_request_cancel(current_setting('test.second_id')::uuid)$$,
  'P0001', 'Nenhum pedido em análise com esta referência', 'another person cannot cancel the request');
reset role;
select pg_temp.actor(1);
set local role authenticated;
select lives_ok($$select public.group_request_cancel(current_setting('test.second_id')::uuid)$$,
  'the person cancels the own request');
select throws_ok($$select public.group_request_cancel(current_setting('test.second_id')::uuid)$$,
  'P0001', 'Nenhum pedido em análise com esta referência', 'a cancelled request cannot be cancelled again');
reset role;
select is((select status from private.group_requests where id = current_setting('test.second_id')::uuid),
  'cancelled', 'the request is cancelled');

-- Aprovação ------------------------------------------------------------------------------
select throws_ok(format($$select public.group_request_approve(%L, %L, null, 'Hospital Novo', 'Emergência adulto', true)$$,
    (select id from first_request), pg_temp.person(1)),
  'P0001', 'Acesso administrativo necessário', 'approval needs administrative access');
select throws_ok(format($$select public.group_request_approve(%L, %L, %L, 'Hospital Novo', 'Emergência adulto', true)$$,
    (select id from first_request), pg_temp.person(5), '96400000-0000-4000-8000-000000000100'),
  'P0001', 'Escolha uma instituição existente ou informe o nome da nova',
  'approval uses either an existing institution or a new one');
select throws_ok(format($$select public.group_request_approve(%L, %L, null, 'Hospital Novo', 'E', true)$$,
    (select id from first_request), pg_temp.person(5)),
  'P0001', 'Use de 3 a 80 caracteres no nome do grupo', 'the final group name is checked');

create temp table approval on commit drop as
  select public.group_request_approve((select id from first_request), pg_temp.person(5), null,
    ' Hospital  Novo de Fortaleza ', 'Emergência adulto', true) as data;
create temp table new_group on commit drop as
  select g.* from public.groups g where g.id = (select (data->>'group_id')::uuid from approval);
select is((select kind::text from new_group), 'institutional', 'the approval creates an institutional group');
select ok((select requires_approval from new_group), 'the team may adjust the approval rule');
select is((select i.name from public.institutions i join new_group g on g.institution_id = i.id),
  'Hospital Novo de Fortaleza', 'a new institution is created with the checked name');
select is((select role::text from public.group_memberships m join new_group g on g.id = m.group_id
  where m.profile_id = pg_temp.person(1) and m.active), 'approver',
  'the requester becomes the approver of the new group');
select is((select status from private.group_requests where id = (select id from first_request)),
  'approved', 'the request is approved');
select is((select href from public.notifications where recipient_id = pg_temp.person(1)
  and event_type = 'group_request.approved'), '/grupos/' || (select id from new_group),
  'the requester is told where the group is');
select is((select d.template from public.notification_email_deliveries d
  join public.notifications n on n.id = d.notification_id
  where n.recipient_id = pg_temp.person(1) and n.event_type = 'group_request.approved'),
  'group_request_reviewed', 'the decision e-mail is queued');
select is((select count(*)::integer from public.audit_events
  where actor_id = pg_temp.person(5) and event_type in
    ('institution.created', 'group.created', 'membership.activated', 'group_request.approved')), 4,
  'the approval is audited step by step');

create temp table approve_again on commit drop as
  select public.group_request_approve((select id from first_request), pg_temp.person(5), null,
    'Outro nome', 'Outro grupo', false) as data;
select ok((select (data->>'already_approved')::boolean from approve_again), 'approving again is harmless');
select is((select count(*)::integer from public.groups where name = 'Outro grupo'), 0,
  'approving again creates nothing');

select pg_temp.actor(1);
set local role authenticated;
select is((select count(*)::integer from public.groups where name = 'Emergência adulto'), 1,
  'the new approver reads the group');
select ok(public.group_request_context()->'requests'
  @> '[{"status": "approved", "final_group_name": "Emergência adulto"}]'::jsonb,
  'the person sees the created group');
reset role;

-- Instituição existente e nome repetido --------------------------------------------------
select set_config('test.third_id', (select id::text from private.group_requests
  where requester_id = pg_temp.person(1) and group_name = 'Centro cirúrgico'), true) is not null;
insert into public.groups (institution_id, name) values
  ('96400000-0000-4000-8000-000000000100', 'Centro Cirúrgico');
select throws_ok(format($$select public.group_request_approve(%L, %L, %L, null, 'Centro cirúrgico', true)$$,
    current_setting('test.third_id'), pg_temp.person(5), '96400000-0000-4000-8000-000000000100'),
  'P0001', 'Já existe um grupo ativo com este nome nesta instituição',
  'an institution does not get two active groups with the same name');
select lives_ok(format($$select public.group_request_approve(%L, %L, %L, null, 'Centro cirúrgico B', false)$$,
    current_setting('test.third_id'), pg_temp.person(5), '96400000-0000-4000-8000-000000000100'),
  'the team approves under an existing institution');
select is((select count(*)::integer from public.institutions where name = 'Hospital Existente'), 1,
  'an existing institution is reused');

-- Recusa ---------------------------------------------------------------------------------
select pg_temp.actor(2);
set local role authenticated;
select lives_ok($$select public.group_request_submit(current_setting('test.fourth')::jsonb)$$,
  'the approver without medical practice asks for a group');
reset role;
select set_config('test.fourth_id', (select id::text from private.group_requests
  where requester_id = pg_temp.person(2)), true) is not null;
select throws_ok(format($$select public.group_request_reject(%L, %L, 'curto')$$,
    current_setting('test.fourth_id'), pg_temp.person(5)),
  'P0001', 'Explique o motivo em 10 a 500 caracteres', 'a rejection needs a reason');
select lives_ok(format($$select public.group_request_reject(%L, %L, '  Não conseguimos confirmar a função com a instituição.  ')$$,
    current_setting('test.fourth_id'), pg_temp.person(5)), 'the team rejects the request');
select throws_ok(format($$select public.group_request_reject(%L, %L, 'Motivo repetido aqui')$$,
    current_setting('test.fourth_id'), pg_temp.person(5)),
  'P0001', 'O pedido não está mais em análise', 'a decided request cannot be decided again');
select throws_ok(format($$select public.group_request_approve(%L, %L, null, 'Hospital', 'Pediatria', true)$$,
    current_setting('test.fourth_id'), pg_temp.person(5)),
  'P0001', 'O pedido não está mais em análise', 'a rejected request cannot be approved');
select is((select href from public.notifications where recipient_id = pg_temp.person(2)
  and event_type = 'group_request.rejected'), '/grupos', 'the requester is told about the rejection');
select pg_temp.actor(2);
set local role authenticated;
select is((public.group_request_context()->'requests'->0->>'decision_reason'),
  'Não conseguimos confirmar a função com a instituição.', 'the person reads the reason');
reset role;

-- Quem decide e elegibilidade na decisão --------------------------------------------------
select pg_temp.actor(6);
set local role authenticated;
select lives_ok($$select public.group_request_submit(current_setting('test.fourth')::jsonb)$$,
  'a doctor with administrative access asks for a group');
reset role;
select throws_ok(format($$select public.group_request_approve(%L, %L, null, 'Hospital Seis', 'Pediatria', true)$$,
    (select id from private.group_requests where requester_id = pg_temp.person(6)), pg_temp.person(6)),
  'P0001', 'Peça a outra pessoa da administração para decidir o seu pedido',
  'nobody decides the own request');

select pg_temp.actor(1);
set local role authenticated;
select lives_ok($$select public.group_request_submit(current_setting('test.fourth')::jsonb)$$,
  'the coordinator asks for another group');
reset role;
update public.profiles set verification_valid_until = now() - interval '1 day' where id = pg_temp.person(1);
select throws_ok(format($$select public.group_request_approve(%L, %L, null, 'Hospital Um', 'Pediatria', true)$$,
    (select id from private.group_requests where requester_id = pg_temp.person(1) and status = 'requested'),
    pg_temp.person(5)),
  'P0001', 'O cadastro de quem pediu não está aprovado e vigente',
  'the registration is checked again at decision time');
update public.profiles set verification_valid_until = now() + interval '60 days' where id = pg_temp.person(1);

-- Encerramento da conta e limite mensal ---------------------------------------------------
select pg_temp.actor(7);
set local role authenticated;
select lives_ok($$select public.group_request_submit(current_setting('test.fourth')::jsonb)$$,
  'a doctor about to close the account asks for a group');
reset role;
update public.profiles set status = 'closed' where id = pg_temp.person(7);
select is((select status from private.group_requests where requester_id = pg_temp.person(7)), 'cancelled',
  'closing the account cancels the open request');

insert into private.group_requests (requester_id, institution_name, city, uf, group_name,
  requester_function, institutional_contact, requires_approval, status, cancelled_at)
select pg_temp.person(8), 'Hospital ' || n, 'Fortaleza', 'CE', 'Grupo ' || n, 'Coordenação',
  'rh@hospital.test', true, 'cancelled', now()
from generate_series(1, 10) n;
select pg_temp.actor(8);
set local role authenticated;
select throws_ok($$select public.group_request_submit(current_setting('test.fourth')::jsonb)$$,
  'P0001', 'Limite de 10 pedidos em 30 dias atingido', 'at most 10 requests in 30 days');
reset role;

-- Fila e cópia dos dados -------------------------------------------------------------------
create temp table queue on commit drop as select public.group_request_queue() as data;
select is((select data->0->>'status' from queue), 'requested', 'open requests come first');
select ok((select data->0->'requester' ? 'eligible' from queue), 'the queue shows if the requester is eligible');
select ok(exists (select 1 from queue, jsonb_array_elements(data) item
  where item->>'status' = 'approved'), 'recent decisions stay in the queue');

select pg_temp.actor(1);
set local role authenticated;
select set_config('test.export', public.privacy_export()::text, true) is not null;
reset role;
select is((select jsonb_array_length(current_setting('test.export')::jsonb->'pedidos_de_grupo')), 4,
  'the data export carries the group requests');
select ok(not (current_setting('test.export')::jsonb->'pedidos_de_grupo'->0 ? 'decided_by'),
  'the reviewer identity stays out of the export');

select * from finish();
rollback;
