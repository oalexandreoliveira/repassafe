-- Registro de erros da aplicação (20261203150000_app_errors).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

select lives_ok($$select public.record_app_error('server', '/plantoes/[id]', 'GET', 'render:Error', 'Banco indisponível', '123', 'req-1')$$,
  'server error is recorded');
select is((select count(*)::int from private.app_errors), 1, 'one row is stored');
select is((select length(fingerprint) from private.app_errors limit 1), 64, 'row carries a fingerprint');

-- Rajada do mesmo erro: no máximo 20 em 10 minutos.
select public.record_app_error('client', '/agenda', null, 'TypeError', 'x is undefined')
from generate_series(1, 25);
select is((select count(*)::int from private.app_errors where source = 'client'), 20,
  'a burst of the same error is capped at 20 rows per 10 minutes');
select public.record_app_error('client', '/agenda', null, 'TypeError', 'y is undefined');
select is((select count(*)::int from private.app_errors where message = 'y is undefined'), 1,
  'a different error is still recorded during a burst');

-- Limites de formato.
select throws_ok($$select public.record_app_error('outro', '/x', null, 'Error', 'm')$$,
  '23514', null, 'unknown source is rejected');
select throws_ok($$select public.record_app_error('server', '/x', 'get', 'Error', 'm')$$,
  '23514', null, 'malformed method is rejected');
select lives_ok($$select public.record_app_error('server', repeat('/a', 200), null, repeat('K', 200), repeat('m', 900))$$,
  'long route, kind and message are truncated instead of failing');

-- Resumo agregado.
select is((select count(*)::int from public.app_error_summary(7)), 4, 'summary has one line per distinct error');
select is((select occurrences::int from public.app_error_summary(7) where message = 'x is undefined'), 20,
  'summary counts occurrences');
select is((select last_digest from public.app_error_summary(7) where route = '/plantoes/[id]'), '123',
  'summary keeps the latest technical digest');

-- Retenção de 90 dias.
insert into private.app_errors (occurred_at, source, route, kind, message, fingerprint)
values (now() - interval '91 days', 'server', '/antigo', 'Error', 'antigo', repeat('a', 64));
select is(private.purge_app_errors(), 1, 'purge removes rows older than 90 days');
select is((select count(*)::int from private.app_errors where route = '/antigo'), 0, 'old row is gone');

-- Acesso.
select ok(not has_function_privilege('authenticated', 'public.record_app_error(text,text,text,text,text,text,text)', 'execute'),
  'clients cannot record errors directly');
select ok(not has_function_privilege('anon', 'public.app_error_summary(integer)', 'execute'),
  'anonymous users cannot read the summary');
select ok(has_function_privilege('service_role', 'public.record_app_error(text,text,text,text,text,text,text)', 'execute'),
  'the server records errors');
select ok(not has_table_privilege('service_role', 'private.app_errors', 'select,insert,update,delete,truncate'),
  'the server only reaches the table through the functions');

select * from finish();
rollback;
