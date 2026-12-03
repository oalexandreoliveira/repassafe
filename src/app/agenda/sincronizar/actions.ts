"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { feedLinks } from "@/features/agenda/feed";
import { requireAgendaUser } from "@/lib/agenda";

export type FeedState = {
  /** Endereços do link recém-gerado; só existem nesta resposta. */
  links?: ReturnType<typeof feedLinks>;
  /** O link foi desativado nesta resposta. */
  revoked?: boolean;
  error?: string;
};

function appOrigin() {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000";
}

/**
 * Gera (intent=issue) ou desativa (intent=revoke) o link de calendário. O código
 * aparece só na resposta de geração: o banco guarda o hash, e gerar de novo
 * desativa o link anterior.
 */
export async function agendaFeedAction(
  _previous: FeedState,
  formData: FormData,
): Promise<FeedState> {
  const identity = await requireAgendaUser();
  if (formData.get("intent") === "revoke") {
    const { error } = await identity.supabase.rpc("agenda_feed_revoke");
    if (error)
      return {
        error: "Não foi possível desativar o link agora. Tente novamente.",
      };
    revalidatePath("/agenda/sincronizar");
    return { revoked: true };
  }
  const token = randomBytes(32).toString("base64url");
  const { error } = await identity.supabase.rpc("agenda_feed_issue", {
    new_token_hash: createHash("sha256").update(token).digest("hex"),
  });
  if (error)
    return { error: "Não foi possível gerar o link agora. Tente novamente." };
  revalidatePath("/agenda/sincronizar");
  return { links: feedLinks(token, appOrigin()) };
}
