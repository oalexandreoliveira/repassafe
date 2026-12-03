import type { Instrumentation } from "next";

/** Desvios de fluxo do Next (redirect, notFound) que não são erros. */
const controlFlow = /^NEXT_(?:REDIRECT|HTTP_ERROR_FALLBACK|NOT_FOUND)/;

/** Erros do servidor (páginas, rotas, ações e proxy) para os logs e para o banco. */
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { errorDigest, errorKind, errorMessage, routeFromFilePath } =
    await import("@/lib/observability/scrub");
  const digest = errorDigest(error);
  if (digest && controlFlow.test(digest)) return;
  const { reportAppError } = await import("@/lib/observability/error-report");
  const requestId = request.headers["x-request-id"];
  await reportAppError({
    source: "server",
    route: routeFromFilePath(context.routePath),
    method: request.method,
    kind: `${context.routeType}:${errorKind(error)}`,
    message: errorMessage(error),
    digest,
    requestId: typeof requestId === "string" ? requestId : undefined,
  });
};
