import { describe, expect, it } from "vitest";
import {
  createNonce,
  noncePolicy,
  staticPolicy,
  usesNonce,
} from "@/lib/security/csp";

const directive = (policy: string, name: string) =>
  policy
    .split("; ")
    .find((item) => item.startsWith(`${name} `))
    ?.split(" ")
    .slice(1) ?? [];

describe("Content-Security-Policy", () => {
  it.each([
    ["/painel", true],
    ["/plantoes", true],
    ["/plantoes/abc/condicoes", true],
    ["/acordos/registrados/novo", true],
    ["/entrar", true],
    ["/senha/nova", true],
    ["/senha/esqueci", false],
    ["/", false],
    ["/termos", false],
    ["/repasse-de-plantao", false],
    ["/plantoesx", false],
  ])("%s usa nonce: %s", (path, expected) => {
    expect(usesNonce(path)).toBe(expected);
  });

  it("rotas dinâmicas aceitam só scripts com o nonce da requisição", () => {
    const scripts = directive(noncePolicy("abc123", false), "script-src");
    expect(scripts).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
  });

  it("páginas pré-geradas mantêm a política sem nonce", () => {
    expect(directive(staticPolicy(false), "script-src")).toEqual([
      "'self'",
      "'unsafe-inline'",
    ]);
  });

  it.each([
    ["nonce", noncePolicy("n", false)],
    ["estática", staticPolicy(false)],
  ])("a política %s mantém as demais restrições", (_label, policy) => {
    for (const rule of [
      "default-src 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "upgrade-insecure-requests",
      "connect-src 'self' https://*.supabase.co",
    ])
      expect(policy.split("; ")).toContain(rule);
  });

  it("desenvolvimento libera eval e o Supabase local, sem forçar HTTPS", () => {
    const policy = noncePolicy("n", true);
    expect(directive(policy, "script-src")).toContain("'unsafe-eval'");
    expect(directive(policy, "connect-src")).toContain(
      "http://127.0.0.1:54321",
    );
    expect(policy).not.toContain("upgrade-insecure-requests");
  });

  it("gera nonce novo e imprevisível a cada requisição", () => {
    const nonces = new Set(Array.from({ length: 50 }, createNonce));
    expect(nonces.size).toBe(50);
    for (const nonce of nonces) expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });
});
