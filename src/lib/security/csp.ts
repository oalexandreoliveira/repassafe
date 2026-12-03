/**
 * Content-Security-Policy do Repassafe.
 *
 * Rotas renderizadas por requisição (a área logada e os fluxos de conta) usam nonce
 * por requisição e 'strict-dynamic', sem 'unsafe-inline' em scripts. Páginas
 * pré-geradas no build (landing, termos, privacidade, guia) não recebem nonce, então
 * mantêm a política de next.config.ts. `scripts/check-csp-routes.mjs` confere, depois
 * do build, que nenhuma rota pré-gerada está em NONCE_ROUTES.
 *
 * Estilos seguem com 'unsafe-inline': atributos style não aceitam nonce.
 */

/** Prefixos de rotas sempre dinâmicas que recebem a política com nonce. */
export const NONCE_ROUTES = [
  "/acordos",
  "/admin",
  "/agenda",
  "/cadastro",
  "/cobertura",
  "/entrar",
  "/grupos",
  "/historico",
  "/mfa",
  "/notificacoes",
  "/painel",
  "/perfil",
  "/plantoes",
  "/senha/nova",
  "/suporte",
] as const;

export function usesNonce(pathname: string) {
  return NONCE_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

function policy(scriptSrc: string, development: boolean) {
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    `connect-src 'self' https://*.supabase.co${
      development
        ? " http://127.0.0.1:54321 http://localhost:54321 ws://127.0.0.1:3000 ws://localhost:3000"
        : ""
    }`,
    "font-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(development ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/** Política das páginas pré-geradas (sem nonce possível). */
export function staticPolicy(development: boolean) {
  return policy("'self' 'unsafe-inline'", development);
}

/** Política das rotas dinâmicas: só scripts com o nonce da requisição. */
export function noncePolicy(nonce: string, development: boolean) {
  return policy(`'self' 'nonce-${nonce}' 'strict-dynamic'`, development);
}

export function createNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
