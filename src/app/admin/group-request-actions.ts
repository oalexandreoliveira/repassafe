"use server";

import { revalidatePath } from "next/cache";
import { adminNoticeFrom } from "@/features/admin/notice";
import {
  approveGroupRequestSchema,
  rejectGroupRequestSchema,
} from "@/features/admin/schemas";
import { rateLimitPolicies } from "@/features/security/rate-limits";
import { requireAdminIdentity } from "@/lib/auth/session";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

async function decisionContext() {
  const identity = await requireAdminIdentity();
  await enforceRateLimit({
    policy: rateLimitPolicies.administration,
    identifier: identity.userId,
    dimension: "user",
    actorId: identity.userId,
  });
  return { identity, admin: createAdminClient() };
}

/**
 * Aprova o pedido de grupo institucional. O banco confere o cadastro de quem pediu,
 * cria a instituição quando é nova, o grupo e o vínculo de aprovador, e avisa a pessoa.
 */
export async function approveGroupRequestAction(formData: FormData) {
  const parsed = approveGroupRequestSchema.parse(Object.fromEntries(formData));
  const { identity, admin } = await decisionContext();
  const isNew = parsed.institutionId === "new";
  const { error } = await admin.rpc("group_request_approve", {
    request_ref: parsed.id,
    actor: identity.userId,
    institution_ref: isNew ? null : parsed.institutionId,
    new_institution_name: isNew ? (parsed.institutionName ?? null) : null,
    final_group_name: parsed.groupName,
    final_requires_approval: parsed.requiresApproval,
  });
  if (error)
    throw adminNoticeFrom(error.message, "Não foi possível aprovar o pedido.");
  revalidatePath("/admin/instituicoes");
}

/** Recusa o pedido com o motivo que a pessoa lê em Meus grupos. */
export async function rejectGroupRequestAction(formData: FormData) {
  const parsed = rejectGroupRequestSchema.parse(Object.fromEntries(formData));
  const { identity, admin } = await decisionContext();
  const { error } = await admin.rpc("group_request_reject", {
    request_ref: parsed.id,
    actor: identity.userId,
    reason: parsed.reason,
  });
  if (error)
    throw adminNoticeFrom(error.message, "Não foi possível recusar o pedido.");
  revalidatePath("/admin/instituicoes");
}
