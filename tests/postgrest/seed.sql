-- Apenas para a instância descartável criada por test:postgrest.
begin;
-- As negativas HTTP por falta de grant também ocorreriam com a RLS desligada.
set local role authenticated;
do $$ begin
  if not (row_security_active('public.notification_email_deliveries') and
          row_security_active('public.agreement_email_deliveries')) then
    raise exception 'RLS deve estar ativa nas duas filas para authenticated';
  end if;
end $$;
reset role;
insert into auth.users (id, aud, role, email, email_confirmed_at)
values ('ab000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'medica@example.test', now());
insert into public.profiles (id, display_name)
values ('ab000000-0000-4000-8000-000000000001', 'Pessoa sintética');
insert into public.notifications (recipient_id, event_type, title, body, href)
values ('ab000000-0000-4000-8000-000000000001', 'registration.reviewed', 'Cadastro analisado', 'Confira.', '/cadastro/completar');
insert into public.agreement_email_deliveries (source, agreement_id, recipient_id, recipient_email, href)
values ('shift', 'ab000000-0000-4000-8000-000000000002', 'ab000000-0000-4000-8000-000000000001',
  'medica@example.test', '/acordos/ab000000-0000-4000-8000-000000000002');
commit;

-- Revisão de 10/11/2026, item 5: oferta livre já selecionada, aguardando o aceite, para
-- duas confirmações simultâneas pela API. E-mails sem confirmação: nada entra nas filas
-- conferidas em email-queues.postgrest.ts.
begin;
insert into auth.users (id, aud, role, email)
values
  ('ab000000-0000-4000-8000-000000000011', 'authenticated', 'authenticated', 'titular@example.test'),
  ('ab000000-0000-4000-8000-000000000012', 'authenticated', 'authenticated', 'substituta@example.test');
insert into public.profiles (id, display_name, role, status, crm_number, crm_state, verification_valid_until)
values
  ('ab000000-0000-4000-8000-000000000011', 'Titular sintético', 'doctor', 'approved', '880011', 'MA', now() + interval '90 days'),
  ('ab000000-0000-4000-8000-000000000012', 'Substituta sintética', 'doctor', 'approved', '880012', 'MA', now() + interval '90 days');
select set_config('request.jwt.claims', '{"sub":"ab000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
insert into public.workflow_commands (id, actor_id, command, payload)
values ('ab000000-0000-4000-8000-000000000021', 'ab000000-0000-4000-8000-000000000011', 'publish_offer',
  jsonb_build_object('starts_at', now() + interval '5 days', 'ends_at', now() + interval '5 days 12 hours',
    'sector', 'UTI concorrência', 'value_cents', 100000, 'payment_terms', 'Pix',
    'payment_due_date', (current_date + 30)::text, 'notes', 'Passagem às 19h na sala 2.',
    'owner_terms_acknowledged', true));
select set_config('request.jwt.claims', '{"sub":"ab000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
insert into public.workflow_commands (id, actor_id, command, target_id)
select 'ab000000-0000-4000-8000-000000000022', 'ab000000-0000-4000-8000-000000000012', 'apply_to_offer', result_id
from public.workflow_commands where id = 'ab000000-0000-4000-8000-000000000021';
select set_config('request.jwt.claims', '{"sub":"ab000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
insert into public.workflow_commands (id, actor_id, command, target_id)
select 'ab000000-0000-4000-8000-000000000023', 'ab000000-0000-4000-8000-000000000011', 'select_candidate', result_id
from public.workflow_commands where id = 'ab000000-0000-4000-8000-000000000022';
commit;
