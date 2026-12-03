import "server-only";

import type { ServerAuditEventType } from "@/features/security/audit-events";
import { createAdminClient } from "@/lib/supabase/admin";

/** O service_role só lê audit_events; a gravação passa pela função do banco. */
export async function recordAuditEvent(input: {
  actorId?: string | null;
  eventType: ServerAuditEventType;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}) {
  const admin = createAdminClient();
  const { error } = await admin.rpc("record_audit_event", {
    actor_ref: input.actorId ?? null,
    event: input.eventType,
    entity: input.entityType,
    entity_ref: input.entityId ?? null,
    details: input.metadata ?? {},
  });
  if (error) throw new Error("Falha ao registrar auditoria");
}
