import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";
import {
  createNonce,
  noncePolicy,
  staticPolicy,
  usesNonce,
} from "@/lib/security/csp";

export async function proxy(request: NextRequest) {
  const development = process.env.NODE_ENV === "development";
  if (!usesNonce(request.nextUrl.pathname)) {
    const response = await updateSession(request);
    response.headers.set("Content-Security-Policy", staticPolicy(development));
    return response;
  }

  // Rotas dinâmicas: o Next lê o nonce do cabeçalho CSP da requisição e o aplica
  // aos próprios scripts; a resposta leva a mesma política.
  const csp = noncePolicy(createNonce(), development);
  const response = await updateSession(request, {
    "content-security-policy": csp,
  });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
