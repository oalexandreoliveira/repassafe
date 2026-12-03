"use client";

import { useEffect } from "react";
import {
  errorDigest,
  errorKind,
  errorMessage,
} from "@/lib/observability/scrub";

const MAX_REPORTS_PER_PAGE = 5;
const sent = new Set<string>();

/**
 * Envia um erro do navegador para /api/client-errors. A mensagem já sai limpa, cada
 * erro vai uma vez e no máximo cinco por carregamento de página. Falhas de envio são
 * ignoradas.
 */
export function reportClientError(error: unknown) {
  if (typeof window === "undefined" || sent.size >= MAX_REPORTS_PER_PAGE)
    return;
  const report = {
    route: window.location.pathname,
    kind: errorKind(error),
    message: errorMessage(error),
    digest: errorDigest(error),
  };
  const key = `${report.kind}|${report.message}`;
  if (sent.has(key)) return;
  sent.add(key);
  try {
    void fetch("/api/client-errors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(report),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Sem rede ou bloqueado: nada a fazer.
  }
}

/** Escuta erros não tratados e promessas rejeitadas da página. */
export function ClientErrorReporter() {
  useEffect(() => {
    const onError = (event: ErrorEvent) =>
      reportClientError(event.error ?? event.message);
    const onRejection = (event: PromiseRejectionEvent) =>
      reportClientError(event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
