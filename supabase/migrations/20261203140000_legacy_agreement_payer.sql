-- Item 12 da revisão independente de 10/11/2026, decidido em 03/12/2026: acordos do
-- mural confirmados antes da data-limite estruturada (payment_due_date nulo) não
-- definem quem paga, e as condições originais podem dizer outra coisa. Neles:
-- - qualquer uma das partes pode informar o pagamento, uma vez;
-- - só a outra parte, que não informou, confirma o recebimento;
-- - qualquer uma das partes pode relatar atraso da fonte pagadora.
-- Nos acordos com data-limite, a regra não muda: quem repassa paga e quem assume
-- recebe.
create or replace function public.record_agreement_payment(
  target_user uuid, request_ref uuid, target_agreement uuid, operation text, input jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  a public.shift_agreements%rowtype;
  previous public.agreement_payment_events%rowtype;
  result uuid;
  description_value text;
  paid date;
  amount integer;
  legacy boolean;
  reporter uuid;
begin
  select * into a from public.shift_agreements where id = target_agreement for update;
  if not found or target_user is null or target_user not in (a.owner_id, a.substitute_id) then
    raise exception 'Registro indisponível';
  end if;
  if request_ref is null or operation not in ('payment', 'receive', 'dispute', 'source_delay') then
    raise exception 'Ação inválida';
  end if;
  description_value := nullif(trim(input->>'description'), '');
  paid := nullif(input->>'paid_on', '')::date;
  amount := nullif(input->>'amount_cents', '')::integer;
  select * into previous from public.agreement_payment_events
    where actor_id = target_user and request_id = request_ref;
  if found then
    if previous.agreement_id <> target_agreement or previous.kind <> operation
      or previous.description is distinct from description_value
      or previous.paid_on is distinct from paid
      or previous.amount_cents is distinct from amount then
      raise exception 'Solicitação conflitante';
    end if;
    return previous.id;
  end if;

  legacy := a.payment_due_date is null;
  select e.actor_id into reporter from public.agreement_payment_events e
    where e.agreement_id = a.id and e.kind = 'payment'
    order by e.created_at limit 1;

  if operation = 'payment' and (
    (not legacy and target_user <> a.owner_id)
    or paid is null or not isfinite(paid)
    or paid > (now() at time zone 'America/Fortaleza')::date
    or amount is distinct from (a.snapshot->>'value_cents')::integer
  ) then
    raise exception 'Informe a data e o valor total do pagamento';
  end if;
  if operation = 'payment' and legacy and reporter is not null and reporter <> target_user then
    raise exception 'O pagamento já foi informado pela outra parte';
  end if;
  if operation = 'receive' and input->>'accepted' is distinct from 'true' then
    raise exception 'Somente quem recebe pode confirmar o recebimento integral';
  end if;
  if operation = 'receive' and not legacy and target_user <> a.substitute_id then
    raise exception 'Somente quem recebe pode confirmar o recebimento integral';
  end if;
  if operation = 'receive' and legacy and reporter = target_user then
    raise exception 'Quem informou o pagamento não confirma o recebimento';
  end if;
  if operation in ('payment', 'receive') and exists (
    select 1 from public.agreement_payment_events where agreement_id = a.id and kind = 'receive'
  ) then
    raise exception 'Recebimento já confirmado';
  end if;
  if operation = 'source_delay' and not legacy and target_user <> a.owner_id then
    raise exception 'Somente quem repassa pode relatar atraso da fonte';
  end if;
  if operation in ('dispute', 'source_delay')
    and coalesce(length(description_value), 0) not between 10 and 2000 then
    raise exception 'Descreva o ocorrido em 10 a 2.000 caracteres';
  end if;

  insert into public.agreement_payment_events
    (request_id, agreement_id, actor_id, kind, paid_on, amount_cents, description)
  values (request_ref, a.id, target_user, operation, paid, amount, description_value)
  returning id into result;
  insert into public.notifications (recipient_id, event_type, title, body, href)
  values (
    case when target_user = a.owner_id then a.substitute_id else a.owner_id end,
    'agreement.payment', 'Atualização do pagamento',
    'Consulte o relato e o acompanhamento do repasse.',
    '/acordos/' || a.id || '/pagamento');
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (target_user, 'agreement.payment.' || operation, 'shift_agreement', a.id,
    jsonb_build_object('event_id', result));
  return result;
end;
$$;
revoke all on function public.record_agreement_payment(uuid, uuid, uuid, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_agreement_payment(uuid, uuid, uuid, text, jsonb)
  to service_role;
