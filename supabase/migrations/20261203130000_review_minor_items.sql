-- Itens 8, 10 e 11 da revisão independente de 10/11/2026 e o aviso de oferta livre
-- da análise de saúde de 02/12/2026.

-- Item 8: quem já é parte de um repasse consegue encerrá-lo (realização, avaliação,
-- cancelamento, desistência) mesmo com o cadastro em revalidação. A validade vencida
-- já não era conferida aqui; o bloqueio estava só no app. Compromissos novos
-- (publicar, candidatar, selecionar, aceitar) seguem exigindo cadastro aprovado e
-- vigente no fluxo do mural. Suspensão e rejeição continuam bloqueando.
do $$
declare
  definition text;
  step text;
begin
  definition := replace(
    pg_get_functiondef('private.process_closure_command()'::regprocedure), chr(13), '');
  step := replace(definition,
    'if not found or actor_profile.status <> ''approved'' or actor_profile.role = ''admin'' then',
    'if not found or actor_profile.status not in (''approved'', ''pending'') or actor_profile.role = ''admin'' then');
  if step = definition then
    raise exception 'Encerramento incompatível com a revalidação do cadastro';
  end if;
  execute step;
end;
$$;

-- Item 10: no registro direto, pagamento informado, recebimento e divergência
-- ficam restritos às partes, como no mural. Aprovadores e convidados seguem lendo
-- os eventos do aceite e da decisão. Os eventos financeiros vêm depois da
-- confirmação, então a cadeia visível ao aprovador continua íntegra até ela.
create function private.external_can_read_event(agreement_ref uuid, event_kind text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select private.external_can_read(agreement_ref)
    and (
      event_kind not in ('payment_reported', 'received', 'disputed')
      or exists (
        select 1 from public.external_agreements a
        where a.id = agreement_ref and auth.uid() in (a.owner_id, a.substitute_id)
      )
    );
$$;
revoke all on function private.external_can_read_event(uuid, text) from public, anon, authenticated;
grant execute on function private.external_can_read_event(uuid, text) to authenticated;

drop policy "external agreement event audiences" on public.external_agreement_events;
create policy "external agreement event audiences" on public.external_agreement_events
  for select to authenticated using (private.external_can_read_event(agreement_id, kind));

-- Item 11: limite de publicações também no banco. A ação do app já limita os
-- comandos por minuto, mas um INSERT direto pela API não passava por ela, e cada
-- oferta livre gera avisos para os médicos aprovados.
create index workflow_commands_actor_command_created_idx
  on public.workflow_commands (actor_id, command, created_at desc);

create function private.limit_offer_publication() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (
    select count(*) from public.workflow_commands c
    where c.actor_id = new.actor_id and c.command = 'publish_offer'
      and c.created_at > now() - interval '1 hour'
  ) >= 30 then
    raise exception 'Limite de publicações por hora atingido';
  end if;
  return new;
end;
$$;
revoke all on function private.limit_offer_publication() from public, anon, authenticated, service_role;
-- Depois de aaa_feedback_workflow_guard e antes do processamento do comando.
create trigger aab_limit_offer_publication
  before insert on public.workflow_commands
  for each row when (new.command = 'publish_offer')
  execute function private.limit_offer_publication();

-- Aviso de oferta publicada: só para quem pode se candidatar (médico aprovado com
-- verificação vigente). Aprovadores que não atuam como médicos deixam de receber
-- aviso de plantão que não podem assumir.
do $$
declare
  definition text;
  step text;
begin
  definition := replace(
    pg_get_functiondef('private.notify_core_workflow_event()'::regprocedure), chr(13), '');
  step := replace(definition,
    'where p.status = ''approved'' and p.role <> ''admin''',
    'where p.status = ''approved'' and p.role = ''doctor'' and p.verification_valid_until > now()');
  if step = definition then
    raise exception 'Aviso de oferta publicada incompatível';
  end if;
  execute step;
end;
$$;
