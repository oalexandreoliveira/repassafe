import { cleanup, render, screen, within } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocked = vi.hoisted(() => ({
  identity: null as null | {
    userId: string;
    supabase: { rpc: ReturnType<typeof vi.fn> };
  },
  admin: {
    rpc: vi.fn(),
    auth: { admin: { updateUserById: vi.fn() } },
    storage: { from: vi.fn() },
  },
  remove: vi.fn(),
  rateLimit: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
  getVerifiedIdentity: async () => mocked.identity,
  requireAdminIdentity: async () => ({ userId: "admin-1" }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mocked.admin,
}));
vi.mock("@/lib/security/rate-limit", async () => {
  class RateLimitExceededError extends Error {}
  return {
    RateLimitExceededError,
    enforceRateLimit: (...args: unknown[]) => mocked.rateLimit(...args),
  };
});
vi.mock("next/cache", () => ({ revalidatePath: mocked.revalidate }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

import { PrivacyDataScreen } from "@/components/screens/privacy-data";
import {
  closureRequestSchema,
  exportFileName,
  type ClosureStatus,
} from "@/features/privacy/closure";
import { accountClosureAction } from "@/app/perfil/dados/actions";
import { POST as exportData } from "@/app/perfil/dados/exportar/route";
import { closeAccountAction } from "@/app/admin/account-closure-actions";
import { RateLimitExceededError } from "@/lib/security/rate-limit";

const userRpc = vi.fn();
beforeEach(() => {
  mocked.identity = { userId: "user-1", supabase: { rpc: userRpc } };
  mocked.rateLimit.mockResolvedValue(undefined);
  mocked.admin.storage.from.mockReturnValue({ remove: mocked.remove });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

describe("pedido de encerramento: validação", () => {
  it("exige a confirmação e limpa o motivo", () => {
    expect(closureRequestSchema.safeParse({}).success).toBe(false);
    expect(
      closureRequestSchema.parse({ confirm: "on", reason: "   " }).reason,
    ).toBeNull();
    expect(
      closureRequestSchema.parse({ confirm: "on", reason: " Mudei " }).reason,
    ).toBe("Mudei");
    expect(
      closureRequestSchema.safeParse({ confirm: "on", reason: "x".repeat(501) })
        .success,
    ).toBe(false);
  });

  it("nomeia o arquivo pelo dia em Fortaleza", () => {
    expect(exportFileName(new Date("2026-12-04T02:00:00.000Z"))).toBe(
      "repassafe-meus-dados-2026-12-03.json",
    );
  });
});

describe("pedido de encerramento: ação", () => {
  it("sem confirmação, aponta o campo e não chama o banco", async () => {
    const state = await accountClosureAction({}, form({ reason: "Motivo" }));
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.confirm).toContain("Confirme");
    expect(userRpc).not.toHaveBeenCalled();
  });

  it("registra o pedido com o motivo", async () => {
    userRpc.mockResolvedValue({ data: "request-1", error: null });
    const state = await accountClosureAction(
      {},
      form({ confirm: "on", reason: " Mudei de área " }),
    );
    expect(userRpc).toHaveBeenCalledWith("account_closure_request", {
      request_reason: "Mudei de área",
    });
    expect(state).toMatchObject({ status: "requested" });
    expect(mocked.revalidate).toHaveBeenCalledWith("/perfil/dados");
  });

  it("explica quando há pendências", async () => {
    userRpc.mockResolvedValue({
      data: null,
      error: { message: "Resolva as pendências antes de pedir o encerramento" },
    });
    const state = await accountClosureAction({}, form({ confirm: "on" }));
    expect(state.message).toContain("pendências com outras pessoas");
  });

  it("cancela o pedido em análise", async () => {
    userRpc.mockResolvedValue({ data: null, error: null });
    const state = await accountClosureAction({}, form({ intent: "cancel" }));
    expect(userRpc).toHaveBeenCalledWith("account_closure_cancel");
    expect(state.status).toBe("cancelled");
  });

  it("sem sessão, leva ao login", async () => {
    mocked.identity = null;
    await expect(accountClosureAction({}, form({}))).rejects.toThrow(
      "redirect:/entrar",
    );
  });
});

describe("exportação", () => {
  const request = (origin: string | null) =>
    new NextRequest("https://www.repassafe.com.br/perfil/dados/exportar", {
      method: "POST",
      headers: origin ? { origin } : {},
    });

  it("recusa outra origem", async () => {
    const response = await exportData(request("https://outro.example"));
    expect(response.status).toBe(403);
    expect(userRpc).not.toHaveBeenCalled();
  });

  it("sem sessão, responde 401 em vez de redirecionar", async () => {
    mocked.identity = null;
    const response = await exportData(request("https://www.repassafe.com.br"));
    expect(response.status).toBe(401);
  });

  it("respeita o limite de frequência", async () => {
    mocked.rateLimit.mockRejectedValue(new RateLimitExceededError());
    const response = await exportData(request("https://www.repassafe.com.br"));
    expect(response.status).toBe(429);
    expect(userRpc).not.toHaveBeenCalled();
  });

  it("entrega o arquivo sem cache", async () => {
    userRpc.mockResolvedValue({
      data: { formato: "repassafe.meus-dados.v1" },
      error: null,
    });
    const response = await exportData(request("https://www.repassafe.com.br"));
    expect(response.status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith("privacy_export");
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="repassafe-meus-dados-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      formato: "repassafe.meus-dados.v1",
    });
  });

  it("falha visível quando o banco não responde", async () => {
    userRpc.mockResolvedValue({ data: null, error: { message: "x" } });
    const response = await exportData(request("https://www.repassafe.com.br"));
    expect(response.status).toBe(503);
  });
});

describe("conclusão pela administração", () => {
  const id = "3f9a1a52-6b0c-4f43-9a52-0f6a3f1d2c11";

  it("encerra no banco, bloqueia o login e remove a foto", async () => {
    mocked.admin.rpc.mockResolvedValue({
      data: {
        user_id: "user-1",
        photos: ["fotos/1.jpg"],
        already_closed: false,
      },
      error: null,
    });
    mocked.admin.auth.admin.updateUserById.mockResolvedValue({ error: null });
    mocked.remove.mockResolvedValue({ error: null });
    await closeAccountAction(form({ id }));
    expect(mocked.admin.rpc).toHaveBeenCalledWith("account_close", {
      request_ref: id,
      actor: "admin-1",
    });
    expect(mocked.admin.auth.admin.updateUserById).toHaveBeenCalledWith(
      "user-1",
      { ban_duration: "876000h" },
    );
    expect(mocked.admin.storage.from).toHaveBeenCalledWith("profile-photos");
    expect(mocked.remove).toHaveBeenCalledWith(["fotos/1.jpg"]);
  });

  it("não bloqueia ninguém se o banco recusar", async () => {
    mocked.admin.rpc.mockResolvedValue({
      data: null,
      error: { message: "O titular tem pendências" },
    });
    await expect(closeAccountAction(form({ id }))).rejects.toThrow();
    expect(mocked.admin.auth.admin.updateUserById).not.toHaveBeenCalled();
  });

  it("falha do bloqueio aparece para a administração repetir", async () => {
    mocked.admin.rpc.mockResolvedValue({
      data: { user_id: "user-1", photos: [], already_closed: true },
      error: null,
    });
    mocked.admin.auth.admin.updateUserById.mockResolvedValue({
      error: { message: "falha" },
    });
    await expect(closeAccountAction(form({ id }))).rejects.toThrow(
      "O bloqueio do acesso falhou.",
    );
  });
});

describe("tela", () => {
  const noop = async () => ({});
  const base: ClosureStatus = { request: null, blockers: [] };

  it("sem pendências, mostra o que acontece e o formulário", () => {
    render(<PrivacyDataScreen status={base} closed={false} action={noop} />);
    expect(
      screen.getByRole("button", { name: "Baixar meus dados" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Conservamos como evidência")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: /acesso será bloqueado/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Pedir encerramento da conta" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/dado de pacientes/)).toBeInTheDocument();
  });

  it("com pendências, lista onde resolver e não oferece o pedido", () => {
    render(
      <PrivacyDataScreen
        status={{
          request: null,
          blockers: [
            {
              kind: "open_offer",
              href: "/plantoes/o1",
              starts_at: "2026-12-10T22:00:00.000Z",
            },
            { kind: "administrative_access", href: null, starts_at: null },
          ],
        }}
        closed={false}
        action={noop}
      />,
    );
    const list = screen.getByRole("list");
    expect(
      within(list).getByText("Oferta publicada em aberto · 10/12/2026, 19:00"),
    ).toBeInTheDocument();
    expect(
      within(list).getByRole("link", {
        name: "Abrir: Oferta publicada em aberto",
      }),
    ).toHaveAttribute("href", "/plantoes/o1");
    expect(
      within(list).getByText("Acesso administrativo ativo"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Pedir encerramento da conta" }),
    ).not.toBeInTheDocument();
  });

  it("com pedido em análise, oferece cancelar", () => {
    render(
      <PrivacyDataScreen
        status={{
          request: {
            id: "r1",
            requested_at: "2026-12-03T20:00:00.000Z",
            reason: null,
          },
          blockers: [],
        }}
        closed={false}
        action={noop}
      />,
    );
    expect(
      screen.getByText(/Pedido registrado em 03\/12\/2026, 17:00/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cancelar pedido de encerramento" }),
    ).toBeInTheDocument();
  });

  it("conta encerrada não oferece download nem pedido", () => {
    render(<PrivacyDataScreen status={base} closed action={noop} />);
    expect(screen.getByText(/Sua conta foi encerrada/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Baixar meus dados" }),
    ).not.toBeInTheDocument();
  });
});
