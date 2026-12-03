-- Alertas de plantões por preferência (03/12/2026). O médico escolhe setores, turno,
-- dias da semana, valor mínimo e se quer só emergenciais, e o aviso "Novo plantão
-- disponível" chega só quando a oferta combina. Sem preferências salvas, tudo segue
-- como antes (recebe todos os avisos). O mural continua mostrando todas as ofertas.
--
-- Turno: dia para início entre 6h e 17h59 em Fortaleza; noite para o restante.
-- Setor: a oferta combina se o setor dela contém uma das palavras (sem diferença
-- entre maiúsculas e minúsculas).
create table private.offer_alert_preferences (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  enabled boolean not null default true,
  sectors text[] not null default '{}' check (cardinality(sectors) <= 10),
  periods text[] not null default '{}' check (periods <@ array['day', 'night']::text[]),
  weekdays smallint[] not null default '{}'
    check (weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  min_value_cents integer check (min_value_cents is null or min_value_cents between 1 and 999999999),
  emergency_only boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table private.offer_alert_preferences enable row level security;
revoke all on private.offer_alert_preferences from public, anon, authenticated, service_role;

-- A oferta combina com as preferências da pessoa? Sem preferências, sim.
create function private.offer_alert_matches(target uuid, offer_ref uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.enabled
      and (cardinality(p.sectors) = 0 or exists (
        select 1 from unnest(p.sectors) word
        where o.sector ilike '%' || replace(replace(replace(word, '\', '\\'), '%', '\%'), '_', '\_') || '%'))
      and (cardinality(p.periods) = 0 or
        (case when extract(hour from o.starts_at at time zone 'America/Fortaleza') between 6 and 17
          then 'day' else 'night' end) = any(p.periods))
      and (cardinality(p.weekdays) = 0 or
        extract(dow from o.starts_at at time zone 'America/Fortaleza')::smallint = any(p.weekdays))
      and (p.min_value_cents is null or o.value_cents >= p.min_value_cents)
      and (not p.emergency_only or o.status = 'open_emergency')
    from private.offer_alert_preferences p
    join public.shift_offers o on o.id = offer_ref
    where p.profile_id = target
  ), true);
$$;
revoke all on function private.offer_alert_matches(uuid, uuid)
  from public, anon, authenticated, service_role;

-- Ações da própria pessoa: lógica em private, invólucro comum em public.
create function private.offer_alerts_save(
  alerts_enabled boolean, alert_sectors text[], alert_periods text[],
  alert_weekdays smallint[], alert_min_value_cents integer, alert_emergency_only boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  clean text[];
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'doctor'
  ) then
    raise exception 'Avisos de plantões indisponíveis';
  end if;
  -- Sem vazios e sem repetir a mesma palavra com outra caixa (fica a primeira forma).
  select coalesce(array_agg(word order by position), '{}') into clean
  from (
    select distinct on (lower(trim(entry))) trim(entry) as word, position
    from unnest(coalesce(alert_sectors, '{}')) with ordinality as typed(entry, position)
    where trim(entry) <> ''
    order by lower(trim(entry)), position
  ) words;
  if cardinality(clean) > 10 or exists (select 1 from unnest(clean) word where length(word) > 60) then
    raise exception 'Use até 10 setores com até 60 caracteres';
  end if;
  insert into private.offer_alert_preferences
    (profile_id, enabled, sectors, periods, weekdays, min_value_cents, emergency_only, updated_at)
  values (auth.uid(), coalesce(alerts_enabled, true), clean,
    coalesce(alert_periods, '{}'), coalesce(alert_weekdays, '{}'),
    alert_min_value_cents, coalesce(alert_emergency_only, false), now())
  on conflict (profile_id) do update set
    enabled = excluded.enabled, sectors = excluded.sectors, periods = excluded.periods,
    weekdays = excluded.weekdays, min_value_cents = excluded.min_value_cents,
    emergency_only = excluded.emergency_only, updated_at = now();
end;
$$;

create function private.offer_alerts_read()
returns table (
  enabled boolean, sectors text[], periods text[], weekdays smallint[],
  min_value_cents integer, emergency_only boolean
)
language sql stable security definer set search_path = '' as $$
  select p.enabled, p.sectors, p.periods, p.weekdays, p.min_value_cents, p.emergency_only
  from private.offer_alert_preferences p
  where p.profile_id = auth.uid();
$$;

create function public.offer_alerts_save(
  alerts_enabled boolean, alert_sectors text[], alert_periods text[],
  alert_weekdays smallint[], alert_min_value_cents integer, alert_emergency_only boolean
) returns void
language sql set search_path = '' as $$
  select private.offer_alerts_save(alerts_enabled, alert_sectors, alert_periods,
    alert_weekdays, alert_min_value_cents, alert_emergency_only);
$$;

create function public.offer_alerts_read()
returns table (
  enabled boolean, sectors text[], periods text[], weekdays smallint[],
  min_value_cents integer, emergency_only boolean
)
language sql stable set search_path = '' as $$
  select * from private.offer_alerts_read();
$$;

revoke all on function
  private.offer_alerts_save(boolean, text[], text[], smallint[], integer, boolean),
  private.offer_alerts_read(),
  public.offer_alerts_save(boolean, text[], text[], smallint[], integer, boolean),
  public.offer_alerts_read()
  from public, anon, authenticated;
grant execute on function
  private.offer_alerts_save(boolean, text[], text[], smallint[], integer, boolean),
  private.offer_alerts_read(),
  public.offer_alerts_save(boolean, text[], text[], smallint[], integer, boolean),
  public.offer_alerts_read()
  to authenticated;

-- Aviso de oferta publicada: além de médico aprovado com verificação vigente, a
-- oferta precisa combinar com as preferências da pessoa.
do $$
declare
  definition text;
  step text;
begin
  definition := replace(
    pg_get_functiondef('private.notify_core_workflow_event()'::regprocedure), chr(13), '');
  step := replace(definition,
    'where p.status = ''approved'' and p.role = ''doctor'' and p.verification_valid_until > now()',
    'where p.status = ''approved'' and p.role = ''doctor'' and p.verification_valid_until > now() and private.offer_alert_matches(p.id, offer_row.id)');
  if step = definition then
    raise exception 'Aviso de oferta publicada incompatível com os alertas';
  end if;
  execute step;
end;
$$;
