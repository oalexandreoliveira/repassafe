import type { NextRequest } from "next/server";

/** Só o próprio site: mesma origem configurada ou mesmo host da requisição. */
export function sameSite(request: NextRequest, origin: string | null) {
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const hosts = new Set([request.nextUrl.host]);
  for (const name of ["x-forwarded-host", "host"]) {
    const value = request.headers.get(name)?.split(",")[0]?.trim();
    if (value) hosts.add(value);
  }
  try {
    if (process.env.NEXT_PUBLIC_APP_URL)
      hosts.add(new URL(process.env.NEXT_PUBLIC_APP_URL).host);
  } catch {
    // URL configurada inválida: valem os hosts da própria requisição.
  }
  return hosts.has(originHost);
}
