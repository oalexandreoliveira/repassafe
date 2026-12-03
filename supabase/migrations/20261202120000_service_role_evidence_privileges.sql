-- Item 4 da revisão independente de 10/11/2026 (backlog P0-04).
-- Os privilégios padrão do Supabase davam ao service_role INSERT, UPDATE, DELETE e
-- TRUNCATE em toda tabela nova de public. Os gatilhos de imutabilidade são por linha e
-- não alcançam TRUNCATE; um INSERT direto fabricaria um elo válido da cadeia de
-- evidência, uma notificação ou um evento de auditoria com efeito de fluxo.
-- A partir daqui o servidor só lê essas tabelas; a escrita ocorre nas funções
-- security definer do próprio banco.

-- 1. Auditoria registrada pelo servidor (antes um INSERT direto em audit_events).
-- Só eventos do próprio servidor: os eventos de oferta, substituição, cadastro
-- versionado e acordo nascem nas funções do banco, porque disparam notificações,
-- métricas do piloto e elos da cadeia. A lista acompanha
-- src/features/security/audit-events.ts.
create function private.record_audit_event(
  actor_ref uuid, event text, entity text, entity_ref uuid, details jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if event is null or event not in (
    'account.registered', 'auth.email_confirmed', 'auth.login.failed',
    'auth.login.succeeded', 'auth.logout', 'auth.password_recovered',
    'auth.password_recovery.failed', 'auth.password_recovery_started',
    'crm.verification.recorded', 'group.created', 'group.updated',
    'institution.created', 'membership.activated', 'membership.deactivated',
    'membership.updated', 'profile.reviewed', 'profile.signup_started',
    'profile.updated', 'security.rate_limit_exceeded'
  ) then
    raise exception 'Evento de auditoria não permitido';
  end if;
  if entity is null or entity !~ '^[a-z][a-z_]{0,63}$' then
    raise exception 'Entidade de auditoria inválida';
  end if;
  if details is null or jsonb_typeof(details) <> 'object' then
    raise exception 'Metadados de auditoria inválidos';
  end if;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (actor_ref, event, entity, entity_ref, details);
end;
$$;
revoke all on function private.record_audit_event(uuid, text, text, uuid, jsonb)
  from public, anon, authenticated, service_role;

-- Ponto de entrada por RPC. O service_role não recebe uso do esquema private.
create function public.record_audit_event(
  actor_ref uuid, event text, entity text, entity_ref uuid default null, details jsonb default '{}'
) returns void
language sql
security definer
set search_path = ''
as $$
  select private.record_audit_event(actor_ref, event, entity, entity_ref, details);
$$;
revoke all on function public.record_audit_event(uuid, text, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.record_audit_event(uuid, text, text, uuid, jsonb) to service_role;

-- 2. Evidência, comandos e registros de encerramento: somente leitura. audit_events
-- fica para 20261202120100, aplicada depois que o servidor passa a usar a função acima:
-- a versão anterior do app ainda grava a auditoria de login e cadastro diretamente.
revoke all on public.shift_agreements, public.agreement_documents,
  public.agreement_evidence_events, public.agreement_payment_events, public.external_agreements,
  public.external_agreement_events, public.workflow_commands, public.closure_commands,
  public.substitutions, public.shift_completions, public.shift_occurrences, public.notifications
  from service_role;
grant select on public.shift_agreements, public.agreement_documents,
  public.agreement_evidence_events, public.agreement_payment_events, public.external_agreements,
  public.external_agreement_events, public.workflow_commands, public.closure_commands,
  public.substitutions, public.shift_completions, public.shift_occurrences, public.notifications
  to service_role;

-- 3. Fila de e-mail dos acordos: o envio só registra a tentativa, como na fila de avisos
-- críticos. Os itens nascem no gatilho security definer queue_agreement_emails.
revoke all on public.agreement_email_deliveries from service_role;
grant select on public.agreement_email_deliveries to service_role;
grant update (state, attempts, first_attempt_at, attempted_at, provider_id, last_error, message)
  on public.agreement_email_deliveries to service_role;

-- 4. TRUNCATE não dispara gatilhos por linha; este bloqueio vale até para o dono da tabela.
create function private.prevent_evidence_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Registros de evidência não podem ser apagados em bloco';
end;
$$;
revoke all on function private.prevent_evidence_truncate() from public, anon, authenticated, service_role;

create trigger audit_events_no_truncate before truncate on public.audit_events
  for each statement execute function private.prevent_evidence_truncate();
create trigger shift_agreements_no_truncate before truncate on public.shift_agreements
  for each statement execute function private.prevent_evidence_truncate();
create trigger agreement_documents_no_truncate before truncate on public.agreement_documents
  for each statement execute function private.prevent_evidence_truncate();
create trigger agreement_evidence_events_no_truncate before truncate on public.agreement_evidence_events
  for each statement execute function private.prevent_evidence_truncate();
create trigger agreement_payment_events_no_truncate before truncate on public.agreement_payment_events
  for each statement execute function private.prevent_evidence_truncate();
create trigger external_agreements_no_truncate before truncate on public.external_agreements
  for each statement execute function private.prevent_evidence_truncate();
create trigger external_agreement_events_no_truncate before truncate on public.external_agreement_events
  for each statement execute function private.prevent_evidence_truncate();
create trigger workflow_commands_no_truncate before truncate on public.workflow_commands
  for each statement execute function private.prevent_evidence_truncate();
create trigger closure_commands_no_truncate before truncate on public.closure_commands
  for each statement execute function private.prevent_evidence_truncate();
create trigger substitutions_no_truncate before truncate on public.substitutions
  for each statement execute function private.prevent_evidence_truncate();
create trigger shift_completions_no_truncate before truncate on public.shift_completions
  for each statement execute function private.prevent_evidence_truncate();
create trigger shift_occurrences_no_truncate before truncate on public.shift_occurrences
  for each statement execute function private.prevent_evidence_truncate();
create trigger notifications_no_truncate before truncate on public.notifications
  for each statement execute function private.prevent_evidence_truncate();

-- 5. Tabelas futuras: o service_role passa a nascer só com SELECT. Uma tabela que o
-- servidor precise gravar diretamente (como waitlist_entries) recebe o grant explícito
-- na própria migration.
alter default privileges for role postgres in schema public revoke all on tables from service_role;
alter default privileges for role postgres in schema public grant select on tables to service_role;

-- 6. Acordo externo em situação final. Confirmado só recebe, uma vez cada, o documento
-- gerado no mesmo comando e a confirmação de recebimento; recusado, rejeitado e
-- cancelado não mudam mais.
create or replace function private.external_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op='DELETE' or tg_table_name='external_agreement_events' then raise exception 'Registro imutável'; end if;
  if (to_jsonb(new)-array['recipient_id','owner_id','substitute_id','status','snapshot','document_text','document_hash','recipient_accepted_at','approved_by','confirmed_at','received_at'])
    is distinct from (to_jsonb(old)-array['recipient_id','owner_id','substitute_id','status','snapshot','document_text','document_hash','recipient_accepted_at','approved_by','confirmed_at','received_at'])
    then raise exception 'Condições imutáveis'; end if;
  if old.document_hash is not null and (new.snapshot is distinct from old.snapshot or new.document_text is distinct from old.document_text or new.document_hash is distinct from old.document_hash
    or new.owner_id is distinct from old.owner_id or new.substitute_id is distinct from old.substitute_id or new.confirmed_at is distinct from old.confirmed_at)
    then raise exception 'Documento imutável'; end if;
  if old.status in ('confirmed','declined','rejected','cancelled') and (
    new.status is distinct from old.status
    or new.recipient_id is distinct from old.recipient_id
    or new.owner_id is distinct from old.owner_id
    or new.substitute_id is distinct from old.substitute_id
    or new.recipient_accepted_at is distinct from old.recipient_accepted_at
    or new.approved_by is distinct from old.approved_by
    or (old.received_at is not null and new.received_at is distinct from old.received_at)
    or (old.status <> 'confirmed' and to_jsonb(new) is distinct from to_jsonb(old))
  ) then raise exception 'Situação final do acordo é imutável'; end if;
  return new;
end;
$$;

comment on function public.record_audit_event(uuid, text, text, uuid, jsonb) is
  'Auditoria do servidor (autenticação, cadastro inicial e administração). Escrita direta em audit_events não é concedida ao service_role.';
