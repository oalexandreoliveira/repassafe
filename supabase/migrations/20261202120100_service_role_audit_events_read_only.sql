-- Segunda etapa do item 4 da revisão de 10/11/2026 (backlog P0-04).
-- Aplicada depois que o servidor passou a gravar auditoria por public.record_audit_event
-- (20261202120000). Fica separada para que a versão anterior do app continue
-- registrando login e cadastro até a promoção do novo build.
revoke all on public.audit_events from service_role;
grant select on public.audit_events to service_role;
