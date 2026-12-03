import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { rateLimitPolicies } from "@/features/security/rate-limits";
import { reportAppError } from "@/lib/observability/error-report";
import { normalizeRoute, scrubMessage } from "@/lib/observability/scrub";
import {
  enforceRateLimit,
  getRequestIp,
  RateLimitExceededError,
} from "@/lib/security/rate-limit";
import { sameSite } from "@/lib/security/same-site";

const reportSchema = z.object({
  route: z.string().min(1).max(500),
  kind: z.string().min(1).max(80),
  message: z.string().min(1).max(2000),
  digest: z.string().max(100).optional(),
});

const noContent = () =>
  new NextResponse(null, {
    status: 204,
    headers: { "cache-control": "no-store" },
  });

/** Recebe erros do navegador (ClientErrorReporter). Só do próprio site, com limite. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!sameSite(request, origin))
    return new NextResponse(null, { status: 403 });
  const body = await request.text();
  if (body.length > 4000) return new NextResponse(null, { status: 413 });
  let parsed: z.infer<typeof reportSchema>;
  try {
    parsed = reportSchema.parse(JSON.parse(body));
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  try {
    await enforceRateLimit({
      policy: rateLimitPolicies.clientErrorIp,
      identifier: await getRequestIp(),
      dimension: "ip",
    });
  } catch (error) {
    // Excesso é descartado em silêncio: o navegador não deve tentar de novo. Se o
    // limitador falhar, o registro segue (o banco já limita rajadas do mesmo erro).
    if (error instanceof RateLimitExceededError) return noContent();
  }
  await reportAppError({
    source: "client",
    route: normalizeRoute(parsed.route),
    kind: parsed.kind.replace(/[^\w.-]/g, "").slice(0, 60) || "Error",
    message: scrubMessage(parsed.message),
    digest: parsed.digest,
    requestId: request.headers.get("x-request-id") ?? undefined,
  });
  return noContent();
}
