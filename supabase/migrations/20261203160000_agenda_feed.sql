-- Agenda sincronizada (03/12/2026): um link de calendário (iCalendar) por pessoa, que
-- o Google Agenda, o calendário do iPhone ou o Outlook assinam e atualizam sozinhos.
-- O link carrega um código aleatório de 256 bits; o banco guarda só o SHA-256 dele.
-- Gerar de novo troca o código (o link anterior para de funcionar); desativar apaga.
-- O calendário recebe só título (setor e local), local, horários e o link para o app:
-- sem valores, nomes de colegas, observações ou pagamentos.
create table private.agenda_feeds (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_accessed_at timestamptz
);
alter table private.agenda_feeds enable row level security;
revoke all on private.agenda_feeds from public, anon, authenticated, service_role;

-- Quem usa a agenda: médico com cadastro aprovado, pendente ou em correção
-- (o mesmo critério de requireAgendaUser em src/lib/agenda.ts).
create function private.agenda_feed_eligible(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = target and p.role = 'doctor'
      and p.status in ('pending', 'approved', 'changes_requested')
  );
$$;
revoke all on function private.agenda_feed_eligible(uuid) from public, anon, authenticated, service_role;

-- Ações da própria pessoa: a lógica com privilégio fica em private (security
-- definer) e o ponto de entrada em public é um invólucro comum, como agenda_command.
create function private.agenda_feed_issue(new_token_hash text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  issued timestamptz;
begin
  if auth.uid() is null or not private.agenda_feed_eligible(auth.uid()) then
    raise exception 'Agenda indisponível';
  end if;
  if new_token_hash is null or new_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Código do link inválido';
  end if;
  insert into private.agenda_feeds (owner_id, token_hash)
  values (auth.uid(), new_token_hash)
  on conflict (owner_id) do update
    set token_hash = excluded.token_hash, created_at = now(), last_accessed_at = null
  returning created_at into issued;
  return issued;
end;
$$;

create function private.agenda_feed_revoke() returns void
language sql security definer set search_path = '' as $$
  delete from private.agenda_feeds where owner_id = auth.uid();
$$;

create function private.agenda_feed_status()
returns table (created_at timestamptz, last_accessed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.created_at, f.last_accessed_at
  from private.agenda_feeds f
  where f.owner_id = auth.uid();
$$;

create function public.agenda_feed_issue(new_token_hash text) returns timestamptz
language sql set search_path = '' as $$
  select private.agenda_feed_issue(new_token_hash);
$$;
create function public.agenda_feed_revoke() returns void
language sql set search_path = '' as $$
  select private.agenda_feed_revoke();
$$;
create function public.agenda_feed_status()
returns table (created_at timestamptz, last_accessed_at timestamptz)
language sql stable set search_path = '' as $$
  select * from private.agenda_feed_status();
$$;

revoke all on function private.agenda_feed_issue(text), private.agenda_feed_revoke(),
  private.agenda_feed_status(), public.agenda_feed_issue(text), public.agenda_feed_revoke(),
  public.agenda_feed_status() from public, anon, authenticated;
grant execute on function private.agenda_feed_issue(text), private.agenda_feed_revoke(),
  private.agenda_feed_status(), public.agenda_feed_issue(text), public.agenda_feed_revoke(),
  public.agenda_feed_status() to authenticated;

-- Eventos do link, lidos pelo servidor (service_role) sem sessão. Devolve
-- {"found": false} para código desconhecido ou conta sem agenda. Plantões de 30 dias
-- atrás a 400 dias à frente, com a mesma regra da agenda: anotações próprias (as
-- repassadas pela agenda aparecem como repassadas), repasses do mural e acordos
-- registrados confirmados de que a pessoa é parte, sem os cancelados e sem repetir o
-- registro que já aparece dentro de uma anotação.
create function public.agenda_feed_events(feed_token_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
  window_start timestamptz := now() - interval '30 days';
  window_end timestamptz := now() + interval '400 days';
  events jsonb;
begin
  select f.owner_id into owner from private.agenda_feeds f where f.token_hash = feed_token_hash;
  if owner is null or not private.agenda_feed_eligible(owner) then
    return jsonb_build_object('found', false);
  end if;
  update private.agenda_feeds set last_accessed_at = now()
  where owner_id = owner
    and (last_accessed_at is null or last_accessed_at < now() - interval '10 minutes');

  with personal as (
    select 'personal-' || e.id as uid,
      case when e.kind = 'own' and (
          exists (
            select 1 from public.shift_agreements a
            join public.substitutions s on s.id = a.substitution_id
            where a.offer_id = e.handover_offer_id and a.owner_id = owner
              and s.status <> 'cancelled')
          or exists (
            select 1 from public.external_agreements x
            where x.id = e.handover_agreement_id and x.status = 'confirmed')
        ) then 'passed' else e.kind end as kind,
      e.starts_at, e.ends_at,
      case when e.sector <> '' then e.sector || ' · ' || e.location else e.location end as title,
      e.location, '/agenda/' || e.id as path
    from public.agenda_entries e
    where e.owner_id = owner and e.starts_at between window_start and window_end
  ),
  mural as (
    select 'mural-' || a.id as uid,
      case when a.owner_id = owner then 'passed' else 'took' end as kind,
      (a.snapshot->>'starts_at')::timestamptz as starts_at,
      (a.snapshot->>'ends_at')::timestamptz as ends_at,
      case when coalesce(a.snapshot->>'sector', '') <> ''
        then (a.snapshot->>'sector') || ' · ' || coalesce(i.name, g.name, 'Oferta livre')
        else coalesce(i.name, g.name, 'Oferta livre') end as title,
      coalesce(i.name, g.name, 'Oferta livre') as location,
      case when exists (select 1 from public.agreement_documents d where d.agreement_id = a.id)
        then '/acordos/' || a.id else '/plantoes/' || a.offer_id end as path
    from public.shift_agreements a
    join public.substitutions s on s.id = a.substitution_id and s.status <> 'cancelled'
    left join public.groups g on g.id = a.group_id
    left join public.institutions i on i.id = g.institution_id
    where (a.owner_id = owner or a.substitute_id = owner)
      and (a.snapshot->>'starts_at')::timestamptz between window_start and window_end
      and not exists (
        select 1 from public.agenda_entries e
        where e.owner_id = owner and e.handover_offer_id = a.offer_id)
  ),
  registered as (
    select 'registered-' || x.id as uid,
      case when x.owner_id = owner then 'passed' else 'took' end as kind,
      x.starts_at, x.ends_at,
      x.sector || ' · ' || x.location as title,
      x.location, '/acordos/registrados/' || x.id as path
    from public.external_agreements x
    where x.status = 'confirmed' and (x.owner_id = owner or x.substitute_id = owner)
      and x.starts_at between window_start and window_end
      and not exists (
        select 1 from public.agenda_entries e
        where e.owner_id = owner and e.handover_agreement_id = x.id)
  )
  select coalesce(jsonb_agg(to_jsonb(item) order by item.starts_at), '[]'::jsonb) into events
  from (
    select * from personal union all select * from mural union all select * from registered
  ) item;

  return jsonb_build_object('found', true, 'events', events);
end;
$$;
revoke all on function public.agenda_feed_events(text) from public, anon, authenticated;
grant execute on function public.agenda_feed_events(text) to service_role;
