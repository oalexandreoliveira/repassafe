-- Integridade da evidência documental (Etapa 1 do plano de adequação).
-- Cobre TC-001/TC-002 (parte SQL), TC-004, TC-011 (negativo, ADR-011) e o backlog
-- P0-04 (item 4 da revisão de 10/11/2026): o service_role só lê as tabelas
-- imutáveis, nenhuma delas aceita TRUNCATE e a auditoria do servidor passa por RPC.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(71);

create function pg_temp.immutable_tables() returns text[] language sql immutable as $$
  select array['public.audit_events', 'public.shift_agreements', 'public.agreement_documents',
    'public.agreement_evidence_events', 'public.agreement_payment_events', 'public.external_agreements',
    'public.external_agreement_events', 'public.workflow_commands', 'public.closure_commands',
    'public.substitutions', 'public.shift_completions', 'public.shift_occurrences', 'public.notifications'];
$$;

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
select ('e1000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'authenticated', 'authenticated',
  'integridade' || n || '@test.invalid', now(), '{}', '{}'
from generate_series(1, 5) n;
insert into public.profiles (id, display_name, role, status, crm_number, crm_state, verification_valid_until)
select ('e1000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Integridade ' || n,
  case when n = 4 then 'approver'::public.app_role else 'doctor'::public.app_role end,
  'approved', '9200' || n, 'MA', now() + interval '90 days'
from generate_series(1, 5) n;
insert into private.registration_drafts (user_id, civil_name, cpf, birth_date, phone, data)
select ('e1000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Pessoa Integridade ' || n,
  '9200000000' || n, '1990-01-01', '+559897777777' || n, '{"practicesMedicine":"yes"}'
from generate_series(1, 5) n;

insert into public.institutions (id, name) values ('e1000000-0000-4000-8000-000000000100', 'Instituição de teste');
insert into public.groups (id, institution_id, name, requires_approval)
values ('e1000000-0000-4000-8000-000000000101', 'e1000000-0000-4000-8000-000000000100', 'Grupo de teste', false);
insert into public.group_memberships (group_id, profile_id, role)
values ('e1000000-0000-4000-8000-000000000101', 'e1000000-0000-4000-8000-000000000001', 'doctor'),
       ('e1000000-0000-4000-8000-000000000101', 'e1000000-0000-4000-8000-000000000002', 'doctor');
insert into public.shift_offers (id, group_id, owner_id, starts_at, ends_at, sector, value_cents, payment_terms, status)
values ('e1000000-0000-4000-8000-000000000200', 'e1000000-0000-4000-8000-000000000101',
  'e1000000-0000-4000-8000-000000000001', now() + interval '5 days', now() + interval '5 days 12 hours',
  'UTI', 120000, '30 dias', 'closed_confirmed');
insert into public.shift_applications (id, offer_id, candidate_id, candidate_display_name, status)
values ('e1000000-0000-4000-8000-000000000300', 'e1000000-0000-4000-8000-000000000200',
  'e1000000-0000-4000-8000-000000000002', 'Integridade 2', 'confirmed');
insert into public.substitutions (id, offer_id, application_id, group_id, owner_id, substitute_id, status,
  confirmation_deadline, substitute_confirmed_at)
values ('e1000000-0000-4000-8000-000000000400', 'e1000000-0000-4000-8000-000000000200',
  'e1000000-0000-4000-8000-000000000300', 'e1000000-0000-4000-8000-000000000101',
  'e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000002', 'confirmed', now(), now());

select set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
insert into public.shift_agreements (id, substitution_id, offer_id, group_id, owner_id, substitute_id, snapshot)
values ('e1000000-0000-4000-8000-000000000500', 'e1000000-0000-4000-8000-000000000400',
  'e1000000-0000-4000-8000-000000000200', 'e1000000-0000-4000-8000-000000000101',
  'e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000002',
  '{"value_cents":120000,"payment_terms":"30 dias"}');
select private.append_agreement_evidence('e1000000-0000-4000-8000-000000000500', 'document_generated', null, '{}');
select set_config('request.jwt.claims', '{}', true);

-- Documento canônico e cadeia.
select is((select count(*)::int from public.agreement_documents where agreement_id = 'e1000000-0000-4000-8000-000000000500'),
  1, 'dossier document is generated with the agreement');
select ok((select document_sha256 = encode(extensions.digest(convert_to(canonical_content_text, 'UTF8'), 'sha256'), 'hex')
  from public.agreement_documents where agreement_id = 'e1000000-0000-4000-8000-000000000500'),
  'document hash matches stored canonical text');
select ok((select event_sha256 = encode(extensions.digest(convert_to(event_content, 'UTF8'), 'sha256'), 'hex')
  from public.agreement_evidence_events where agreement_id = 'e1000000-0000-4000-8000-000000000500' limit 1),
  'event hash matches stored event content');

-- TC-001: tentativas de alterar conteúdo aceito (privilégio de dono da tabela).
select throws_ok($$update public.agreement_documents set canonical_content_text = 'x'
  where agreement_id = 'e1000000-0000-4000-8000-000000000500'$$, 'P0001', 'Documentos e evidências do acordo são imutáveis',
  'document text cannot be updated');
select throws_ok($$update public.agreement_documents set document_sha256 = repeat('0', 64)
  where agreement_id = 'e1000000-0000-4000-8000-000000000500'$$, 'P0001', 'Documentos e evidências do acordo são imutáveis',
  'document hash cannot be updated');
select throws_ok($$delete from public.agreement_documents
  where agreement_id = 'e1000000-0000-4000-8000-000000000500'$$, 'P0001', 'Documentos e evidências do acordo são imutáveis',
  'document cannot be deleted');
select throws_ok($$update public.agreement_evidence_events set event_content = 'x'
  where agreement_id = 'e1000000-0000-4000-8000-000000000500'$$, 'P0001', 'Documentos e evidências do acordo são imutáveis',
  'evidence event cannot be updated');
select throws_ok($$delete from public.agreement_evidence_events
  where agreement_id = 'e1000000-0000-4000-8000-000000000500'$$, 'P0001', 'Documentos e evidências do acordo são imutáveis',
  'evidence event cannot be deleted');
select throws_ok($$update public.shift_agreements set snapshot = '{"value_cents":1}'
  where id = 'e1000000-0000-4000-8000-000000000500'$$, 'P0001', 'Acordos confirmados são imutáveis',
  'agreement snapshot cannot be updated');

-- Privilégios: clientes e service_role não escrevem nas tabelas de evidência do fluxo A.
select ok(not has_table_privilege('authenticated', 'public.agreement_documents', 'insert')
  and not has_table_privilege('authenticated', 'public.agreement_documents', 'update')
  and not has_table_privilege('authenticated', 'public.agreement_documents', 'delete'),
  'authenticated cannot write agreement documents');
select ok(not has_table_privilege('authenticated', 'public.agreement_evidence_events', 'insert')
  and not has_table_privilege('authenticated', 'public.agreement_evidence_events', 'update')
  and not has_table_privilege('authenticated', 'public.agreement_evidence_events', 'delete'),
  'authenticated cannot write evidence events');
select ok(not has_table_privilege('authenticated', 'public.agreement_evidence_events', 'truncate')
  and not has_table_privilege('authenticated', 'public.agreement_evidence_events', 'references')
  and not has_table_privilege('authenticated', 'public.agreement_evidence_events', 'trigger'),
  'authenticated has no destructive or structural privileges on evidence events');
select ok(not has_table_privilege('anon', 'public.agreement_evidence_events', 'select'),
  'anonymous clients cannot read evidence events');
select ok((select relrowsecurity from pg_class where oid = 'public.agreement_evidence_events'::regclass),
  'evidence events remain protected by RLS');
-- P0-04: os privilégios padrão do Supabase concediam ALL (inclusive TRUNCATE) ao
-- service_role; as migrations 20261202120000 e 20261202120100 deixam só a leitura.
select ok(not has_table_privilege('service_role', 'public.agreement_documents', 'update')
  and not has_table_privilege('service_role', 'public.agreement_evidence_events', 'update')
  and not has_table_privilege('service_role', 'public.agreement_documents', 'truncate')
  and not has_table_privilege('service_role', 'public.agreement_evidence_events', 'truncate'),
  'service_role cannot update or truncate flow A evidence tables');

-- TC-002 (parte SQL): a adulteração de bytes é detectável por recálculo.
-- Um papel com privilégio pode desativar o gatilho; o controle detectivo é o hash.
alter table public.agreement_documents disable trigger agreement_documents_immutable;
update public.agreement_documents set canonical_content_text = canonical_content_text || ' '
  where agreement_id = 'e1000000-0000-4000-8000-000000000500';
alter table public.agreement_documents enable trigger agreement_documents_immutable;
select isnt((select document_sha256 from public.agreement_documents where agreement_id = 'e1000000-0000-4000-8000-000000000500'),
  (select encode(extensions.digest(convert_to(canonical_content_text, 'UTF8'), 'sha256'), 'hex')
   from public.agreement_documents where agreement_id = 'e1000000-0000-4000-8000-000000000500'),
  'one extra byte in the canonical text is detected by hash recomputation');

-- TC-004: terceiros não leem documento nem eventos.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select is((select count(*)::int from public.agreement_documents where agreement_id = 'e1000000-0000-4000-8000-000000000500'), 0, 'outsider cannot read agreement documents');
-- A2: privilégio de tabela e leituras reais sob RLS, sem service_role.
select ok(has_table_privilege('authenticated', 'public.agreement_evidence_events', 'select'),
  'parties can read the evidence trail used by /acordos/[id]');
select is((select count(*)::int from public.agreement_evidence_events where agreement_id = 'e1000000-0000-4000-8000-000000000500'),
  0, 'outsider cannot read evidence events');
select set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.agreement_documents where agreement_id = 'e1000000-0000-4000-8000-000000000500'), 1, 'substitute reads own agreement document');
select ok((select count(*) > 0 from public.agreement_evidence_events where agreement_id = 'e1000000-0000-4000-8000-000000000500'),
  'substitute reads own evidence events');
select set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select ok((select count(*) > 0 from public.agreement_evidence_events where agreement_id = 'e1000000-0000-4000-8000-000000000500'),
  'owner reads own evidence events');
reset role;
insert into public.group_memberships (group_id, profile_id, role) values
  ('e1000000-0000-4000-8000-000000000101', 'e1000000-0000-4000-8000-000000000004', 'approver'),
  ('e1000000-0000-4000-8000-000000000101', 'e1000000-0000-4000-8000-000000000005', 'doctor');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select ok((select count(*) > 0 from public.agreement_evidence_events where agreement_id = 'e1000000-0000-4000-8000-000000000500'),
  'active group approver reads evidence events');
reset role;
update public.group_memberships set active = false where group_id = 'e1000000-0000-4000-8000-000000000101'
  and profile_id = 'e1000000-0000-4000-8000-000000000004';
set local role authenticated;
select is((select count(*)::int from public.agreement_evidence_events where agreement_id = 'e1000000-0000-4000-8000-000000000500'),
  0, 'inactive approver cannot read evidence events');
select set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select is((select count(*)::int from public.agreement_evidence_events where agreement_id = 'e1000000-0000-4000-8000-000000000500'),
  0, 'group membership alone does not expose evidence events');
reset role;
set local role anon;
select throws_ok($$select * from public.agreement_evidence_events$$, '42501',
  'permission denied for table agreement_evidence_events', 'anonymous evidence query is denied');
reset role;

-- TC-011 (negativo, ADR-011): só pessoa natural médica elegível pode ser parte.
select set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
set local role authenticated;
select is(public.external_agreement_context()->>'eligible', 'false', 'non-doctor role is not eligible to be a party');
select throws_ok($$select public.external_agreement_command(gen_random_uuid(), 'create', null, jsonb_build_object(
  'creator_role', 'owner', 'recipient_email', 'integridade1@test.invalid', 'location', 'Local', 'sector', 'UTI',
  'starts_at', now() + interval '2 days', 'ends_at', now() + interval '3 days', 'value_cents', 100000,
  'due_date', current_date + 10, 'payment_method', 'Pix', 'accepted', true))$$,
  'P0001', 'Complete seu cadastro para registrar o acordo', 'non-doctor role cannot create an agreement');
reset role;
select ok(not exists (select 1 from information_schema.columns where table_schema = 'public'
  and table_name = 'external_agreements' and column_name in ('company_id', 'cnpj', 'legal_representative_id')),
  'no legal-entity party columns exist on agreements (ADR-011)');

-- Backlog P0-04: o servidor não escreve diretamente em acordo, evidência, auditoria,
-- comandos nem registros de encerramento.
select ok(not has_table_privilege('service_role', 'public.external_agreements', 'update'),
  'service_role cannot update external agreements directly');
insert into public.external_agreements (id, creator_id, creator_role, recipient_email, recipient_id, owner_id, substitute_id, location, sector, starts_at, ends_at, value_cents, due_date, payment_method, terms, terms_hash, status, confirmed_at)
values ('e1000000-0000-4000-8000-000000000600', 'e1000000-0000-4000-8000-000000000001', 'owner', 'integridade2@test.invalid', 'e1000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000002', 'Local', 'UTI', now() + interval '2 days', now() + interval '3 days', 100000, current_date + 10, 'Pix', '{}', '', 'confirmed', now());
select throws_ok($$update public.external_agreements set status = 'cancelled' where id = 'e1000000-0000-4000-8000-000000000600'$$,
  'P0001', 'Situação final do acordo é imutável', 'confirmed external agreement status is terminal');
select lives_ok($$update public.external_agreements set received_at = now() where id = 'e1000000-0000-4000-8000-000000000600'$$,
  'confirmed external agreement still records the receipt');
select throws_ok($$update public.external_agreements set received_at = now() + interval '1 day' where id = 'e1000000-0000-4000-8000-000000000600'$$,
  'P0001', 'Situação final do acordo é imutável', 'the receipt is recorded only once');

-- Laço sobre todas as tabelas imutáveis: sem escrita do service_role e sem TRUNCATE.
select is(array(
    select format('%I.%I', n.nspname, c.relname)
    from pg_trigger tg join pg_class c on c.oid = tg.tgrelid join pg_namespace n on n.oid = c.relnamespace
    join pg_proc p on p.oid = tg.tgfoid
    where n.nspname = 'public' and not tg.tgisinternal and tg.tgtype & 24 > 0
      and (p.proname like 'prevent\_%' or p.proname = 'external_guard')
    except select unnest(pg_temp.immutable_tables())),
  '{}'::text[], 'every table guarded by an immutability trigger is covered below');
select ok(not (has_any_column_privilege('service_role', t, 'INSERT') or has_any_column_privilege('service_role', t, 'UPDATE')
    or has_table_privilege('service_role', t, 'DELETE') or has_table_privilege('service_role', t, 'TRUNCATE'))
    and has_table_privilege('service_role', t, 'SELECT'),
  format('service_role only reads %s', t))
from unnest(pg_temp.immutable_tables()) t;
select ok(exists(select 1 from pg_trigger tg where tg.tgrelid = t::regclass and not tg.tgisinternal
    and tg.tgtype & 32 = 32 and tg.tgtype & 2 = 2 and tg.tgtype & 1 = 0),
  format('%s blocks TRUNCATE with a statement trigger', t))
from unnest(pg_temp.immutable_tables()) t;
select throws_ok($$truncate public.agreement_evidence_events$$, 'P0001',
  'Registros de evidência não podem ser apagados em bloco', 'even the table owner cannot truncate the evidence chain');
select ok(not has_table_privilege('service_role', 'public.agreement_email_deliveries', 'INSERT,DELETE,TRUNCATE')
    and has_column_privilege('service_role', 'public.agreement_email_deliveries', 'state', 'UPDATE')
    and not has_column_privilege('service_role', 'public.agreement_email_deliveries', 'recipient_email', 'UPDATE')
    and not has_column_privilege('service_role', 'public.agreement_email_deliveries', 'href', 'UPDATE'),
  'agreement email worker only records attempts');
select ok(not has_function_privilege('authenticated', 'public.record_audit_event(uuid,text,text,uuid,jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.record_audit_event(uuid,text,text,uuid,jsonb)', 'EXECUTE'),
  'clients cannot record server audit events');

-- O que a chave do servidor ainda faz, e o que deixou de fazer.
set local role service_role;
select is((select count(*)::int from public.agreement_documents where agreement_id = 'e1000000-0000-4000-8000-000000000500'),
  1, 'service_role still reads the agreement document for administrators');
select throws_ok($$insert into public.agreement_evidence_events select * from public.agreement_evidence_events
  where agreement_id = 'e1000000-0000-4000-8000-000000000500' limit 1$$, '42501',
  'permission denied for table agreement_evidence_events', 'service_role cannot forge a link of the evidence chain');
select throws_ok($$insert into public.audit_events (actor_id, event_type, entity_type, entity_id)
  values ('e1000000-0000-4000-8000-000000000002', 'substitution.confirmed', 'substitution', 'e1000000-0000-4000-8000-000000000400')$$,
  '42501', 'permission denied for table audit_events', 'service_role cannot insert audit events directly');
select throws_ok($$truncate public.audit_events$$, '42501', 'permission denied for table audit_events',
  'service_role cannot truncate the audit trail');
select lives_ok($$select public.record_audit_event(null, 'auth.login.failed', 'authentication', null, '{"probe":"p0-04"}')$$,
  'server audit event is recorded through the RPC');
select is((select count(*)::int from public.audit_events where event_type = 'auth.login.failed' and metadata->>'probe' = 'p0-04'),
  1, 'recorded server audit event is stored once');
select throws_ok($$select public.record_audit_event('e1000000-0000-4000-8000-000000000002', 'substitution.confirmed',
  'substitution', 'e1000000-0000-4000-8000-000000000400', '{}')$$, 'P0001', 'Evento de auditoria não permitido',
  'the RPC refuses workflow events that would append evidence');
select throws_ok($$select public.record_audit_event(null, 'auth.logout', 'authentication', null, '[]')$$, 'P0001',
  'Metadados de auditoria inválidos', 'audit metadata must be an object');
reset role;

select * from finish();
rollback;
