import { NextResponse, type NextRequest } from "next/server";
import { exportFileName } from "@/features/privacy/closure";
import { rateLimitPolicies } from "@/features/security/rate-limits";
import { getVerifiedIdentity } from "@/lib/auth/session";
import {
  enforceRateLimit,
  RateLimitExceededError,
} from "@/lib/security/rate-limit";
import { sameSite } from "@/lib/security/same-site";

const noStore = { "Cache-Control": "private, no-store" };

/**
 * Cópia dos dados pessoais da própria pessoa, em JSON. POST do próprio site: gerar
 * a cópia registra auditoria e conta no limite de frequência.
 */
export async function POST(request: NextRequest) {
  if (!sameSite(request, request.headers.get("origin")))
    return new NextResponse(null, { status: 403, headers: noStore });
  const identity = await getVerifiedIdentity();
  // Chamada pelo botão da página: sem sessão, responde em vez de redirecionar.
  if (!identity)
    return new NextResponse("Entre de novo para baixar seus dados.", {
      status: 401,
      headers: noStore,
    });
  try {
    await enforceRateLimit({
      policy: rateLimitPolicies.privacyExport,
      identifier: identity.userId,
      dimension: "user",
      actorId: identity.userId,
    });
  } catch (error) {
    if (error instanceof RateLimitExceededError)
      return new NextResponse(
        "Você já baixou seus dados várias vezes na última hora. Tente mais tarde.",
        { status: 429, headers: noStore },
      );
    throw error;
  }
  const { data, error } = await identity.supabase.rpc("privacy_export");
  if (error || !data)
    return new NextResponse(
      "Não foi possível gerar a cópia dos seus dados. Tente novamente.",
      { status: 503, headers: noStore },
    );
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      ...noStore,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(new Date())}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
