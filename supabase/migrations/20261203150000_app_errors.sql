-- Registro de erros da aplicação (servidor e navegador), decidido em 03/12/2026: a
-- Vercel no plano Hobby guarda os logs por 1 hora e não tem alertas, e não entra
-- fornecedor novo. O app remove e-mails, identificadores, CPF e telefones da mensagem
-- antes de gravar; aqui só ficam rota, tipo, mensagem curta e o resumo técnico.
create table private.app_errors (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  source text not null check (source in ('server', 'client')),
  route text not null check (length(route) between 1 and 200),
  method text check (method is null or method ~ '^[A-Z]{3,7}$'),
  kind text not null check (length(kind) between 1 and 80),
  message text not null check (length(message) between 1 and 300),
  digest text check (digest is null or length(digest) <= 100),
  request_id text check (request_id is null or length(request_id) <= 100),
  fingerprint text not null check (length(fingerprint) = 64)
);
create index app_errors_occurred_idx on private.app_errors (occurred_at desc);
create index app_errors_fingerprint_idx on private.app_errors (fingerprint, occurred_at desc);
alter table private.app_errors enable row level security;
revoke all on private.app_errors from public, anon, authenticated, service_role;

-- Grava um erro. Um mesmo erro (mesma origem, rota, tipo e mensagem) grava no máximo
-- 20 vezes em 10 minutos, para uma rajada não encher a tabela.
create function public.record_app_error(
  error_source text, error_route text, error_method text, error_kind text,
  error_message text, error_digest text default null, error_request_id text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  print text;
begin
  print := encode(sha256(convert_to(
    concat_ws('|', error_source, error_route, error_kind, error_message), 'UTF8')), 'hex');
  if (
    select count(*) from private.app_errors
    where fingerprint = print and occurred_at > now() - interval '10 minutes'
  ) >= 20 then
    return;
  end if;
  insert into private.app_errors (source, route, method, kind, message, digest, request_id, fingerprint)
  values (error_source, left(error_route, 200), nullif(error_method, ''), left(error_kind, 80),
    left(error_message, 300), left(nullif(error_digest, ''), 100),
    left(nullif(error_request_id, ''), 100), print);
end;
$$;
revoke all on function public.record_app_error(text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.record_app_error(text, text, text, text, text, text, text)
  to service_role;

-- Resumo para a administração: um erro por linha, com contagem e primeira/última vez.
create function public.app_error_summary(window_days integer default 7)
returns table (
  fingerprint text, source text, route text, kind text, message text,
  occurrences bigint, first_seen timestamptz, last_seen timestamptz, last_digest text
)
language sql stable security definer set search_path = '' as $$
  select e.fingerprint, min(e.source), min(e.route), min(e.kind), min(e.message),
    count(*), min(e.occurred_at), max(e.occurred_at),
    (array_agg(e.digest order by e.occurred_at desc) filter (where e.digest is not null))[1]
  from private.app_errors e
  where e.occurred_at > now() - make_interval(days => least(greatest(window_days, 1), 90))
  group by e.fingerprint
  order by max(e.occurred_at) desc
  limit 100;
$$;
revoke all on function public.app_error_summary(integer) from public, anon, authenticated;
grant execute on function public.app_error_summary(integer) to service_role;

-- Retenção de 90 dias.
create function private.purge_app_errors() returns integer
language sql security definer set search_path = '' as $$
  with removed as (
    delete from private.app_errors where occurred_at < now() - interval '90 days' returning 1
  )
  select count(*)::integer from removed;
$$;
revoke all on function private.purge_app_errors() from public, anon, authenticated, service_role;

do $$
declare
  current_job record;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron ausente: limpeza de erros não agendada';
    return;
  end if;
  for current_job in select jobid from cron.job where jobname = 'purge-app-errors' loop
    perform cron.unschedule(current_job.jobid);
  end loop;
  perform cron.schedule('purge-app-errors', '30 6 * * *', 'select private.purge_app_errors()');
end;
$$;
