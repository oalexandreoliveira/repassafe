/**
 * Eventos que o servidor registra por `public.record_audit_event`. O banco recusa
 * qualquer outro: eventos de oferta, substituição, cadastro versionado e acordo
 * nascem nas funções do próprio banco, porque disparam notificações, métricas e
 * elos da cadeia de evidência. Manter igual à lista da migration
 * `20261202120000_service_role_evidence_privileges.sql`.
 */
export const serverAuditEventTypes = [
  "account.registered",
  "auth.email_confirmed",
  "auth.login.failed",
  "auth.login.succeeded",
  "auth.logout",
  "auth.password_recovered",
  "auth.password_recovery.failed",
  "auth.password_recovery_started",
  "crm.verification.recorded",
  "group.created",
  "group.updated",
  "institution.created",
  "membership.activated",
  "membership.deactivated",
  "membership.updated",
  "profile.reviewed",
  "profile.signup_started",
  "profile.updated",
  "security.rate_limit_exceeded",
] as const;

export type ServerAuditEventType = (typeof serverAuditEventTypes)[number];
