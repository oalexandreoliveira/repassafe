import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { log } from "@/lib/observability/logger";

export type AppErrorReport = {
  source: "server" | "client";
  route: string;
  method?: string;
  kind: string;
  /** Já limpa por scrubMessage. */
  message: string;
  digest?: string;
  requestId?: string;
};

/**
 * Registra o erro nos logs da Vercel e em private.app_errors. Nunca lança: uma falha
 * ao registrar não pode virar outro erro para quem está usando o app.
 */
export async function reportAppError(report: AppErrorReport) {
  log("error", `app.error.${report.source}`, {
    route: report.route,
    method: report.method,
    kind: report.kind,
    detail: report.message,
    digest: report.digest,
    requestId: report.requestId,
  });
  try {
    const { error } = await createAdminClient().rpc("record_app_error", {
      error_source: report.source,
      error_route: report.route,
      error_method: report.method ?? null,
      error_kind: report.kind,
      error_message: report.message,
      error_digest: report.digest ?? null,
      error_request_id: report.requestId ?? null,
    });
    if (error) log("warn", "app.error.persist_failed", { route: report.route });
  } catch {
    log("warn", "app.error.persist_failed", { route: report.route });
  }
}
