"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rateLimitPolicies } from "@/features/security/rate-limits";
import { requireAdminIdentity } from "@/lib/auth/session";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

/** Cerca de 100 anos: o provedor de autenticação não tem bloqueio sem prazo. */
const BAN_DURATION = "876000h";

type CloseResult = {
  user_id: string;
  photos: string[];
  already_closed: boolean;
};

/**
 * Conclui o encerramento pedido pelo titular. O banco confere as pendências, apaga
 * o que serve só ao uso do app e preserva as evidências; aqui o servidor bloqueia o
 * login e remove as fotos. Repetir a ação num pedido concluído refaz só essas duas
 * etapas, para cobrir uma falha no meio do caminho.
 */
export async function closeAccountAction(formData: FormData) {
  const identity = await requireAdminIdentity();
  await enforceRateLimit({
    policy: rateLimitPolicies.administration,
    identifier: identity.userId,
    dimension: "user",
    actorId: identity.userId,
  });
  const { id } = z.object({ id: z.uuid() }).parse(Object.fromEntries(formData));
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("account_close", {
    request_ref: id,
    actor: identity.userId,
  });
  if (error) throw new Error("Não foi possível encerrar a conta.");
  const result = data as CloseResult;

  const { error: banError } = await admin.auth.admin.updateUserById(
    result.user_id,
    { ban_duration: BAN_DURATION },
  );
  if (banError) throw new Error("O bloqueio do acesso falhou.");
  if (result.photos.length) {
    const { error: storageError } = await admin.storage
      .from("profile-photos")
      .remove(result.photos);
    if (storageError) throw new Error("A remoção da foto falhou.");
  }
  revalidatePath("/admin/suporte");
}
