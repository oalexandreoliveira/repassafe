"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  closureRequestSchema,
  type ClosureState,
} from "@/features/privacy/closure";
import { getVerifiedIdentity } from "@/lib/auth/session";

/** Pede (intent=request) ou cancela (intent=cancel) o encerramento da conta. */
export async function accountClosureAction(
  _previous: ClosureState,
  formData: FormData,
): Promise<ClosureState> {
  const identity = await getVerifiedIdentity();
  if (!identity) redirect("/entrar");

  if (formData.get("intent") === "cancel") {
    const { error } = await identity.supabase.rpc("account_closure_cancel");
    if (error)
      return {
        status: "error",
        message:
          "Não foi possível cancelar o pedido agora. Atualize a página e tente novamente.",
      };
    revalidatePath("/perfil/dados");
    return {
      status: "cancelled",
      message: "Pedido cancelado. Sua conta continua ativa.",
    };
  }

  const parsed = closureRequestSchema.safeParse({
    confirm: formData.get("confirm") ?? undefined,
    reason: formData.get("reason") ?? undefined,
  });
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
    };

  const { error } = await identity.supabase.rpc("account_closure_request", {
    request_reason: parsed.data.reason,
  });
  if (error) {
    const pending = error.message.includes("pendências");
    return {
      status: "error",
      message: pending
        ? "Há pendências com outras pessoas. Resolva os itens listados e tente de novo."
        : error.message.includes("em análise")
          ? "Já existe um pedido de encerramento em análise."
          : "Não foi possível registrar o pedido agora. Tente novamente.",
    };
  }
  revalidatePath("/perfil/dados");
  return {
    status: "requested",
    message:
      "Pedido registrado. A equipe conclui o encerramento e envia a confirmação para o seu e-mail.",
  };
}
