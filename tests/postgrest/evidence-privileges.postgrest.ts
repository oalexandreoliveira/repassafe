import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { recordAuditEvent } from "@/lib/security/audit";

vi.mock("server-only", () => ({}));

const api = process.env.QUEUE_TEST_API_URL;
if (api !== "http://127.0.0.1:55321")
  throw new Error(
    "Execute pnpm test:postgrest para criar a instância descartável.",
  );
const anonKey = process.env.QUEUE_TEST_ANON_KEY!;
const serviceKey = process.env.QUEUE_TEST_SERVICE_KEY!;

beforeAll(() => {
  vi.stubEnv("APP_ENV", "test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", api);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", serviceKey);
  vi.stubEnv("RATE_LIMIT_PEPPER", randomUUID());
  vi.stubEnv("MONITORING_TOKEN", randomUUID());
});
afterAll(() => {
  vi.unstubAllEnvs();
});

function client(key: string) {
  return createClient(api!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

test("o servidor registra auditoria pela função do banco", async () => {
  const probe = randomUUID();
  await recordAuditEvent({
    eventType: "auth.login.failed",
    entityType: "authentication",
    metadata: { probe },
  });
  const { data } = await client(serviceKey)
    .from("audit_events")
    .select("actor_id,event_type,entity_type,entity_id,metadata")
    .eq("metadata->>probe", probe)
    .single()
    .throwOnError();
  expect(data).toEqual({
    actor_id: null,
    event_type: "auth.login.failed",
    entity_type: "authentication",
    entity_id: null,
    metadata: { probe },
  });
});

test("eventos de fluxo e clientes não passam pela auditoria do servidor", async () => {
  const forged = {
    actor_ref: "ab000000-0000-4000-8000-000000000001",
    event: "shift_offer.terms_acknowledged",
    entity: "shift_offer",
    entity_ref: randomUUID(),
    details: {},
  };
  const refused = await client(serviceKey).rpc("record_audit_event", forged);
  expect(refused.error?.code).toBe("P0001");
  const anonymous = await client(anonKey).rpc("record_audit_event", {
    ...forged,
    event: "auth.logout",
    entity: "authentication",
  });
  expect(anonymous.error?.code).toBe("42501");
});

test("a chave do servidor só lê auditoria, evidência e notificações", async () => {
  const admin = client(serviceKey);
  const insert = await admin.from("audit_events").insert({
    event_type: "auth.logout",
    entity_type: "authentication",
  });
  expect(insert.error?.code).toBe("42501");
  const { data: notification } = await admin
    .from("notifications")
    .select("id")
    .eq("recipient_id", "ab000000-0000-4000-8000-000000000001")
    .single()
    .throwOnError();
  const update = await admin
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notification.id);
  expect(update.error?.code).toBe("42501");
  for (const table of [
    "audit_events",
    "notifications",
    "agreement_evidence_events",
    "external_agreement_events",
    "workflow_commands",
  ]) {
    const removal = await admin.from(table).delete().eq("id", randomUUID());
    expect(removal.error?.code, table).toBe("42501");
  }
});
