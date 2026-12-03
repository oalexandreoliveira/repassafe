import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  errorDigest,
  errorKind,
  normalizeRoute,
  routeFromFilePath,
  scrubMessage,
} from "@/lib/observability/scrub";

const mocks = vi.hoisted(() => ({
  report: vi.fn(),
  rateLimit: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/observability/error-report", () => ({
  reportAppError: mocks.report,
}));
vi.mock("@/lib/security/rate-limit", () => ({
  enforceRateLimit: mocks.rateLimit,
  getRequestIp: async () => "203.0.113.9",
  RateLimitExceededError: class RateLimitExceededError extends Error {},
}));

beforeEach(() => vi.clearAllMocks());

describe("limpeza das mensagens", () => {
  it("remove e-mail, identificador, CPF, telefone e token", () => {
    const message = scrubMessage(
      // Valor fictício longo, sem formato de chave de serviço real.
      `Falha para ana.souza@exemplo.com.br no plantão 3f0c2a1e-1b2c-4d3e-8f90-123456789abc, CPF 123.456.789-09, tel +55 (98) 99123-4567, chave ${"exemplo".repeat(6)}`,
    );
    expect(message).not.toMatch(
      /ana\.souza|3f0c2a1e|123\.456|99123|exemploexemplo/,
    );
    expect(message).toContain("[e-mail]");
    expect(message).toContain("[id]");
    expect(message).toContain("[cpf]");
    expect(message).toContain("[número]");
    expect(message).toContain("[token]");
  });

  it("limita o tamanho e não deixa mensagem vazia", () => {
    expect(scrubMessage("x ".repeat(400)).length).toBeLessThanOrEqual(300);
    expect(scrubMessage("   ")).toBe("Erro sem mensagem");
  });

  it("tira identificadores e parâmetros da rota", () => {
    expect(
      normalizeRoute(
        "/plantoes/3f0c2a1e-1b2c-4d3e-8f90-123456789abc/condicoes?candidatura=1#x",
      ),
    ).toBe("/plantoes/[id]/condicoes");
    expect(normalizeRoute("/agenda/2026/12")).toBe("/agenda/[n]/[n]");
    expect(routeFromFilePath("/src/app/plantoes/[id]/page")).toBe(
      "/plantoes/[id]",
    );
    expect(routeFromFilePath("/app/page")).toBe("/");
  });

  it("identifica tipo e resumo técnico do erro", () => {
    const error = Object.assign(new TypeError("x"), { digest: "123456" });
    expect(errorKind(error)).toBe("TypeError");
    expect(errorDigest(error)).toBe("123456");
    expect(errorKind("texto")).toBe("string");
  });
});

describe("POST /api/client-errors", () => {
  const post = async (body: unknown, origin = "http://localhost:3000") => {
    const { POST } = await import("@/app/api/client-errors/route");
    const { NextRequest } = await import("next/server");
    return POST(
      new NextRequest("http://localhost:3000/api/client-errors", {
        method: "POST",
        headers: origin ? { origin, "content-type": "application/json" } : {},
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );
  };
  const valid = {
    route: "/agenda/3f0c2a1e-1b2c-4d3e-8f90-123456789abc",
    kind: "TypeError",
    message: "Falha para ana@exemplo.com",
  };

  it("registra o erro limpo e responde sem conteúdo", async () => {
    const response = await post(valid);
    expect(response.status).toBe(204);
    expect(mocks.report).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "client",
        route: "/agenda/[id]",
        kind: "TypeError",
        message: "Falha para [e-mail]",
      }),
    );
  });

  it("recusa outra origem, corpo inválido e corpo grande", async () => {
    expect((await post(valid, "https://outro.site")).status).toBe(403);
    expect((await post(valid, "")).status).toBe(403);
    expect((await post("{não é json")).status).toBe(400);
    expect((await post({ ...valid, message: "x".repeat(4100) })).status).toBe(
      413,
    );
    expect(mocks.report).not.toHaveBeenCalled();
  });

  it("descarta em silêncio quando passa do limite", async () => {
    const { RateLimitExceededError } =
      await import("@/lib/security/rate-limit");
    mocks.rateLimit.mockRejectedValueOnce(new RateLimitExceededError());
    expect((await post(valid)).status).toBe(204);
    expect(mocks.report).not.toHaveBeenCalled();
  });
});

describe("onRequestError", () => {
  const runtime = process.env.NEXT_RUNTIME;
  beforeEach(() => {
    process.env.NEXT_RUNTIME = "nodejs";
  });
  afterEach(() => {
    process.env.NEXT_RUNTIME = runtime;
  });
  const context = {
    routerKind: "App Router",
    routePath: "/src/app/plantoes/[id]/page",
    routeType: "render",
    renderSource: "server-rendering",
    revalidateReason: undefined,
    renderType: "dynamic",
  } as const;

  it("registra erro do servidor com a rota do arquivo e o id da requisição", async () => {
    const { onRequestError } = await import("@/instrumentation");
    await onRequestError(
      Object.assign(new Error("Banco indisponível para ana@exemplo.com"), {
        digest: "998877",
      }),
      {
        path: "/plantoes/3f0c2a1e-1b2c-4d3e-8f90-123456789abc",
        method: "GET",
        headers: { "x-request-id": "req-1" },
      },
      context,
    );
    expect(mocks.report).toHaveBeenCalledWith({
      source: "server",
      route: "/plantoes/[id]",
      method: "GET",
      kind: "render:Error",
      message: "Banco indisponível para [e-mail]",
      digest: "998877",
      requestId: "req-1",
    });
  });

  it("ignora redirecionamentos e páginas não encontradas", async () => {
    const { onRequestError } = await import("@/instrumentation");
    for (const digest of [
      "NEXT_REDIRECT;replace;/entrar;307;",
      "NEXT_HTTP_ERROR_FALLBACK;404",
    ])
      await onRequestError(
        Object.assign(new Error(digest), { digest }),
        { path: "/painel", method: "GET", headers: {} },
        context,
      );
    expect(mocks.report).not.toHaveBeenCalled();
  });
});
