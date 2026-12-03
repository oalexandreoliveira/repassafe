import { createHash } from "node:crypto";
import { agendaFeedIcs, type AgendaFeedEvent } from "@/features/agenda/ics";
import { FEED_TOKEN_PATTERN } from "@/features/agenda/feed";
import { rateLimitPolicies } from "@/features/security/rate-limits";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  enforceRateLimit,
  getRequestIp,
  RateLimitExceededError,
} from "@/lib/security/rate-limit";

const notFound = () =>
  new Response("Link de calendário inválido ou desativado.", {
    status: 404,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" },
  });

/**
 * Calendário assinável da agenda. Não usa sessão: o código do link identifica a
 * pessoa. O banco recebe só o hash do código; o calendário, só plantões sem valores
 * nem nomes. Tentativas com código errado contam no limite por IP.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  const token = file.replace(/\.ics$/, "");
  if (!FEED_TOKEN_PATTERN.test(token)) return notFound();

  const { data, error } = await createAdminClient().rpc("agenda_feed_events", {
    feed_token_hash: createHash("sha256").update(token).digest("hex"),
  });
  if (error)
    return new Response(null, {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "600" },
    });
  const result = data as { found: boolean; events?: AgendaFeedEvent[] };
  if (!result.found) {
    try {
      await enforceRateLimit({
        policy: rateLimitPolicies.agendaFeedMissIp,
        identifier: await getRequestIp(),
        dimension: "ip",
      });
    } catch (limit) {
      if (limit instanceof RateLimitExceededError)
        return new Response(null, { status: 429 });
    }
    return notFound();
  }

  const origin = process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
  return new Response(
    agendaFeedIcs(result.events ?? [], { now: new Date(), origin }),
    {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="repassafe-plantoes.ics"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow",
      },
    },
  );
}
