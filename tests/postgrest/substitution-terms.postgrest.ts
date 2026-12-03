import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "vitest";

// Revisão independente de 10/11/2026, item 5: duas confirmações realmente simultâneas,
// cada uma em sua conexão, sobre a seleção criada em tests/postgrest/seed.sql.
const api = process.env.QUEUE_TEST_API_URL;
if (api !== "http://127.0.0.1:55321")
  throw new Error(
    "Execute pnpm test:postgrest para criar a instância descartável.",
  );
const anonKey = process.env.QUEUE_TEST_ANON_KEY!;
const serviceKey = process.env.QUEUE_TEST_SERVICE_KEY!;
const substituteId = "ab000000-0000-4000-8000-000000000012";

function client(key: string, bearer = key) {
  return createClient(api!, key, {
    global: { headers: { Authorization: `Bearer ${bearer}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function token(sub: string) {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = {
    role: "authenticated",
    sub,
    exp: Math.floor(Date.now() / 1000) + 300,
  };
  const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}`;
  const signature = createHmac("sha256", process.env.QUEUE_TEST_JWT_SECRET!)
    .update(body)
    .digest("base64url");
  return `${body}.${signature}`;
}

test("duas confirmações simultâneas registram um único aceite da versão exibida", async () => {
  const substitute = client(anonKey, token(substituteId));
  const admin = client(serviceKey);
  const { data: selection } = await substitute
    .from("substitutions")
    .select("id,terms_sha256,terms_content_text")
    .eq("substitute_id", substituteId)
    .single()
    .throwOnError();
  expect(selection.terms_sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.parse(selection.terms_content_text).terms.notes).toBe(
    "Passagem às 19h na sala 2.",
  );

  const confirm = (hash: string) =>
    substitute
      .from("workflow_commands")
      .insert({
        id: randomUUID(),
        actor_id: substituteId,
        command: "confirm_substitution",
        target_id: selection.id,
        payload: { accepted: true, terms_acknowledged: true, terms_hash: hash },
      })
      .select("result_id")
      .single();

  const stale = await confirm("0".repeat(64));
  expect(stale.error?.message).toBe(
    "A versão das condições não corresponde à registrada na seleção",
  );

  const results = await Promise.all([
    confirm(selection.terms_sha256),
    confirm(selection.terms_sha256),
  ]);
  expect(results.filter((result) => !result.error)).toHaveLength(1);
  expect(results.find((result) => result.error)?.error?.message).toBe(
    "Confirmação indisponível",
  );

  const { data: agreements } = await admin
    .from("shift_agreements")
    .select("id,snapshot")
    .eq("substitution_id", selection.id)
    .throwOnError();
  expect(agreements).toHaveLength(1);
  expect(agreements[0].snapshot.terms_sha256).toBe(selection.terms_sha256);
  const { data: acceptances } = await admin
    .from("agreement_evidence_events")
    .select("id")
    .eq("agreement_id", agreements[0].id)
    .eq("event_type", "substitute_accepted")
    .throwOnError();
  expect(acceptances).toHaveLength(1);
  const { data: document } = await admin
    .from("agreement_documents")
    .select("schema_version,canonical_content")
    .eq("agreement_id", agreements[0].id)
    .single()
    .throwOnError();
  expect(document.schema_version).toBe("2.0");
  expect(document.canonical_content.accepted_terms).toEqual({
    sha256: selection.terms_sha256,
    canonical_text: selection.terms_content_text,
  });
});
