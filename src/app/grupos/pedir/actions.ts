"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  groupRequestErrorMessage,
  groupRequestSchema,
  type GroupRequestField,
  type GroupRequestState,
} from "@/features/groups/requests";
import { getVerifiedIdentity } from "@/lib/auth/session";

const fields: GroupRequestField[] = [
  "institutionName",
  "city",
  "uf",
  "groupName",
  "requesterFunction",
  "institutionalContact",
  "requiresApproval",
  "notes",
  "confirm",
];

/** Envia o pedido de grupo institucional; a equipe decide em /admin/instituicoes. */
export async function groupRequestAction(
  previous: GroupRequestState,
  formData: FormData,
): Promise<GroupRequestState> {
  const identity = await getVerifiedIdentity();
  if (!identity) redirect("/entrar");

  const raw = Object.fromEntries(
    fields.map((field) => {
      const value = formData.get(field);
      return [field, typeof value === "string" ? value : undefined];
    }),
  ) as Partial<Record<GroupRequestField, string>>;
  const attempt = (previous.attempt ?? 0) + 1;
  const parsed = groupRequestSchema.safeParse(raw);
  if (!parsed.success)
    return {
      status: "error",
      message: "Confira os campos indicados.",
      fieldErrors: Object.fromEntries(
        parsed.error.issues.map((issue) => [
          String(issue.path[0]),
          issue.message,
        ]),
      ),
      values: raw,
      attempt,
    };

  const data = parsed.data;
  const { error } = await identity.supabase.rpc("group_request_submit", {
    input: {
      institution_name: data.institutionName,
      city: data.city,
      uf: data.uf,
      group_name: data.groupName,
      requester_function: data.requesterFunction,
      institutional_contact: data.institutionalContact,
      requires_approval: data.requiresApproval,
      notes: data.notes,
    },
  });
  if (error)
    return {
      status: "error",
      message: groupRequestErrorMessage(error.message),
      values: raw,
      attempt,
    };
  revalidatePath("/grupos");
  redirect("/grupos?pedido=enviado");
}

/** Cancela um pedido ainda em análise. */
export async function cancelGroupRequestAction(formData: FormData) {
  const identity = await getVerifiedIdentity();
  if (!identity) redirect("/entrar");
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) redirect("/grupos?pedido=falhou");
  const { error } = await identity.supabase.rpc("group_request_cancel", {
    request_ref: id.data,
  });
  revalidatePath("/grupos");
  redirect(error ? "/grupos?pedido=falhou" : "/grupos?pedido=cancelado");
}
