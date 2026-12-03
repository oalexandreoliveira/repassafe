/**
 * Limpeza de erros antes de registrar: nada de e-mail, identificador, CPF ou telefone
 * na mensagem, e rotas sem identificadores. Usado no servidor e no navegador.
 */

const uuid =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

export function scrubMessage(text: string) {
  const clean = text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[e-mail]")
    .replace(uuid, "[id]")
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[cpf]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[número]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[token]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
  return clean || "Erro sem mensagem";
}

/** "/plantoes/3f0c…/condicoes?x=1" → "/plantoes/[id]/condicoes" */
export function normalizeRoute(path: string) {
  const pathname = path.split(/[?#]/)[0] || "/";
  return (
    pathname
      .replace(uuid, "[id]")
      .split("/")
      .map((segment) => (/^\d+$/.test(segment) ? "[n]" : segment))
      .join("/")
      .slice(0, 200) || "/"
  );
}

/** Rota do arquivo do Next ("/src/app/plantoes/[id]/page") como rota da aplicação. */
export function routeFromFilePath(routePath: string) {
  return normalizeRoute(
    routePath
      .replace(/^\/?(?:src\/)?app(?=\/|$)/, "")
      .replace(/\/(?:page|route|layout|default)$/, "") || "/",
  );
}

export function errorKind(error: unknown) {
  const name =
    error instanceof Error
      ? error.name
      : typeof error === "object" && error && "name" in error
        ? String((error as { name: unknown }).name)
        : typeof error;
  return name.replace(/[^\w.-]/g, "").slice(0, 60) || "Error";
}

export function errorMessage(error: unknown) {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error && "message" in error
        ? String((error as { message: unknown }).message)
        : String(error);
  return scrubMessage(raw);
}

export function errorDigest(error: unknown) {
  return typeof error === "object" && error && "digest" in error
    ? String((error as { digest: unknown }).digest).slice(0, 100)
    : undefined;
}
