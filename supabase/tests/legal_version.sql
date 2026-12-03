begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();

-- Versões dos documentos guardadas em private.legal_document_versions (item 7 da
-- revisão de 10/11/2026): o aceite aponta para um texto registrado, o envio do
-- cadastro consulta a tabela e uma versão nova é só um insert, com prazo opcional
-- para os aceites da anterior.

insert into auth.users(id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select ('96000000-0000-0000-0000-00000000000'||n)::uuid,'authenticated','authenticated','legal'||n||'@registration.test',now(),'{}','{}' from generate_series(1,6) n;

create function pg_temp.person(n integer) returns uuid language sql as $$
  select ('96000000-0000-0000-0000-00000000000'||n)::uuid
$$;
create function pg_temp.prepare(n integer, cpf text, phone text) returns void language sql as $$
  select public.registration_save(pg_temp.person(n),
    jsonb_build_object('civilName','Pessoa Legal '||n,'displayName','Dra Legal '||n,'cpf',cpf,'birthDate','1990-01-01',
      'phone',phone,'practicesMedicine','yes','crmNumber','9600'||n,'crmState','MA'),0)::text::void;
  select public.registration_photo(pg_temp.person(n),'96000000-0000-0000-0000-00000000000'||n||'/foto');
$$;
create function pg_temp.hash(doc text, doc_version text) returns text language sql as $$
  select content_hash from private.legal_document_versions where document=doc and version=doc_version
$$;
create function pg_temp.submits(n integer) returns boolean language plpgsql as $$
begin
  perform public.registration_submit(pg_temp.person(n),2);
  return true;
exception when others then
  return false;
end;
$$;
select pg_temp.prepare(1,'52998224725','+5598991000001');
select pg_temp.prepare(2,'11144477735','+5598991000002');
select pg_temp.prepare(3,'39053344705','+5598991000003');
select pg_temp.prepare(4,'86288366757','+5598991000004');
select pg_temp.prepare(5,'12345678909','+5598991000005');
select pg_temp.prepare(6,'98765432100','+5598991000006');

-- Textos registrados ------------------------------------------------------------
select is((select count(*)::int from private.legal_document_versions where version in ('2026-09-29','2026-11-15','2026-11-16')),6,
  'the three published versions of both documents are stored');
select ok((select bool_and(content_hash = encode(sha256(convert_to(content,'UTF8')),'hex')) from private.legal_document_versions),
  'every stored hash is the SHA-256 of the stored text');
select ok((select bool_and((content::jsonb)->>'version' = version) from private.legal_document_versions),
  'every stored text declares its own version');
select is(private.legal_current_version('terms'), private.legal_current_version('privacy'),
  'terms and privacy share the current version');
select ok(pg_get_functiondef('public.registration_submit(uuid,integer)'::regprocedure) not like '%2026-11-%',
  'submission no longer hardcodes versions or transition dates');

-- Aceite ------------------------------------------------------------------------
select throws_ok($$select public.registration_accept(pg_temp.person(1),'2020-01-01',repeat('a',64),repeat('b',64))$$,
  'P0001','Versão dos documentos não vigente','unknown version is not accepted');
select throws_ok(format($$select public.registration_accept(pg_temp.person(1),%L,repeat('a',64),%L)$$,
    private.legal_current_version('terms'), pg_temp.hash('privacy',private.legal_current_version('privacy'))),
  'P0001','Texto dos documentos diferente da versão registrada','a text that differs from the registered version is not accepted');
select throws_ok($$select public.registration_accept(pg_temp.person(1),'2026-09-29',pg_temp.hash('terms','2026-09-29'),pg_temp.hash('privacy','2026-09-29'))$$,
  'P0001','Versão dos documentos não vigente','a version past its transition window is not accepted');
select throws_ok($$insert into private.legal_acceptances(user_id,document,version,content_hash) values(pg_temp.person(1),'terms','2026-11-16',repeat('c',64))$$,
  '23503',null,'a new acceptance must point to a registered text');
select throws_ok($$select public.registration_submit(pg_temp.person(1),2)$$,'P0001','Aceite os documentos atuais',
  'nothing accepted blocks submission');

insert into private.legal_acceptances(user_id,document,version,content_hash)
values(pg_temp.person(2),'terms',private.legal_current_version('terms'),pg_temp.hash('terms',private.legal_current_version('terms')));
select throws_ok($$select public.registration_submit(pg_temp.person(2),2)$$,'P0001','Aceite os documentos atuais',
  'both documents must be accepted');
select lives_ok(format($$select public.registration_accept(pg_temp.person(2),%L,%L,%L)$$,
    private.legal_current_version('terms'), pg_temp.hash('terms',private.legal_current_version('terms')),
    pg_temp.hash('privacy',private.legal_current_version('privacy'))),
  'current version with the registered texts is accepted');
select lives_ok($$select public.registration_submit(pg_temp.person(2),2)$$,'current version of both documents allows submission');

-- Aceite antigo, gravado antes do prazo acabar.
insert into private.legal_acceptances(user_id,document,version,content_hash)
values(pg_temp.person(3),'terms','2026-09-29',pg_temp.hash('terms','2026-09-29')),
  (pg_temp.person(3),'privacy','2026-09-29',pg_temp.hash('privacy','2026-09-29'));
select is(pg_temp.submits(3), now() < timestamptz '2026-11-17 03:00:00+00',
  'version 2026-09-29 is accepted only during its transition window');
insert into private.legal_acceptances(user_id,document,version,content_hash)
values(pg_temp.person(4),'terms','2026-11-15',pg_temp.hash('terms','2026-11-15')),
  (pg_temp.person(4),'privacy','2026-11-15',pg_temp.hash('privacy','2026-11-15'));
select is(pg_temp.submits(4), now() < timestamptz '2026-11-18 03:00:00+00',
  'version 2026-11-15 is accepted only during its transition window');

-- Versão nova publicada por insert, com prazo para a anterior ----------------------
-- O envio de uma mesma revisão é idempotente; cada cenário usa uma pessoa.
create temp table previous_version as select private.legal_current_version('terms') as version;
create function pg_temp.accept_previous(n integer) returns void language sql as $$
  select public.registration_accept(pg_temp.person(n), (select version from previous_version),
    pg_temp.hash('terms',(select version from previous_version)),
    pg_temp.hash('privacy',(select version from previous_version)))
$$;
select lives_ok($$select pg_temp.accept_previous(5)$$,'person 5 accepts the version in force before the update');
select lives_ok($$select pg_temp.accept_previous(6)$$,'person 6 accepts the version in force before the update');

update private.legal_document_versions set accepted_until = now() + interval '1 day'
where version = (select version from previous_version);
insert into private.legal_document_versions(document,version,content,content_hash,effective_from)
select doc, '2099-01-01', c, encode(sha256(convert_to(c,'UTF8')),'hex'), now() - interval '1 minute'
from (values ('terms'),('privacy')) d(doc),
  lateral (select jsonb_build_object('title',doc,'version','2099-01-01','sections','[]'::jsonb)::text c) t;
select is(private.legal_current_version('terms'),'2099-01-01','a newer version in force becomes current');
select ok(pg_temp.submits(5),'the previous version still works during its transition window');
update private.legal_document_versions set accepted_until = now() where version = (select version from previous_version);
select ok(not pg_temp.submits(6),'after the window the previous version requires a new acceptance');
select throws_ok($$select pg_temp.accept_previous(6)$$,'P0001','Versão dos documentos não vigente',
  'the previous version can no longer be accepted');
select lives_ok($$select public.registration_accept(pg_temp.person(6),'2099-01-01',pg_temp.hash('terms','2099-01-01'),pg_temp.hash('privacy','2099-01-01'))$$,
  'the new version is accepted with its registered texts');
select ok(pg_temp.submits(6),'submission works again after accepting the new version');

-- Imutabilidade -------------------------------------------------------------------
select throws_ok($$update private.legal_document_versions set content = content || ' ' where version = '2026-11-16' and document = 'terms'$$,
  'P0001','Versão publicada dos documentos não pode ser alterada','published text cannot change');
select throws_ok($$update private.legal_document_versions set effective_from = now() where version = '2026-11-16' and document = 'terms'$$,
  'P0001','Versão publicada dos documentos não pode ser alterada','effective date cannot change');
select throws_ok($$delete from private.legal_document_versions where version = '2026-09-29'$$,
  'P0001','Versão publicada dos documentos não pode ser alterada','published versions cannot be deleted');
select throws_ok($$truncate private.legal_document_versions cascade$$,
  'P0001','Versão publicada dos documentos não pode ser alterada','published versions cannot be truncated');

-- Acesso -----------------------------------------------------------------------------
select ok(not has_table_privilege('service_role','private.legal_document_versions','insert,update,delete,truncate'),
  'service_role cannot write versions');
select ok(not has_table_privilege('authenticated','private.legal_document_versions','select'),
  'authenticated users cannot read the table directly');

select * from finish();
rollback;
