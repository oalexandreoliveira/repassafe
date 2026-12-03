import { createHash } from "node:crypto";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { now, ownerId, uti, viewerId } from "@/app/dev/telas/fixtures";
import { SubstituteConditions } from "@/components/screens/conditions-confirmation";
import {
  ShiftDetail,
  type ShiftDetailActions,
} from "@/components/screens/shift-detail";
import type { DisplayedTerms } from "@/features/shifts/accepted-terms";

const mocks = vi.hoisted(() => ({ insert: vi.fn(), single: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(path);
  },
}));
vi.mock("@/lib/auth/session", () => ({ requireAdminIdentity: vi.fn() }));
vi.mock("@/lib/security/rate-limit", () => ({ enforceRateLimit: vi.fn() }));
vi.mock("@/lib/shifts/data", () => ({
  requireApprovedProfessional: async () => {
    const query = {
      select: () => query,
      eq: () => query,
      insert: (row: unknown) => {
        mocks.insert(row);
        return query;
      },
      maybeSingle: async () => ({ data: null }),
      single: mocks.single,
    };
    return { userId: viewerId, supabase: { from: () => query } };
  },
}));
import {
  confirmSubstitutionAction,
  decideSubstitutionAction,
} from "@/app/plantoes/actions";
import { displayedTerms } from "@/lib/shifts/accepted-terms";

afterEach(cleanup);

const hash = "4be1c0d2a3f4e5d6c7b8a9f0e1d2c3b4a5f6e7d8c9b0a1f2e3d4c5b6a7f8e9d0";
const substitutionId = "40000000-0000-4000-8000-000000000001";
// Versão congelada difere da oferta atual: a tela precisa mostrar a congelada.
const terms: DisplayedTerms = {
  sha256: hash,
  offer: { ...uti, notes: "Passagem às 18h45 na sala 3." },
};

function hashFields(form: HTMLFormElement) {
  return Array.from(
    form.querySelectorAll<HTMLInputElement>('input[name="termsHash"]'),
  ).map((input) => input.value);
}

describe("S09 · quem assume responde à versão congelada", () => {
  it("mostra as condições e o hash da versão congelada", () => {
    render(
      <SubstituteConditions
        offer={{ ...uti, notes: "Texto atual diferente" }}
        terms={terms}
        substitutionId={substitutionId}
        confirm={vi.fn()}
      />,
    );
    expect(screen.getByText("Passagem às 18h45 na sala 3.")).toBeVisible();
    expect(screen.queryByText("Texto atual diferente")).not.toBeInTheDocument();
    const version = screen.getByRole("region", {
      name: "Versão das condições",
    });
    expect(within(version).getByText(`sha256 ${hash}`)).toBeVisible();
  });

  it("envia o hash exibido no aceite e na recusa", async () => {
    const confirm = vi.fn();
    const { container } = render(
      <SubstituteConditions
        offer={uti}
        terms={terms}
        substitutionId={substitutionId}
        confirm={confirm}
      />,
    );
    const forms = Array.from(container.querySelectorAll("form"));
    expect(forms).toHaveLength(2);
    for (const form of forms) expect(hashFields(form)).toEqual([hash]);

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.submit(document.getElementById("aceitar-condicoes")!);
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    const accepted = confirm.mock.calls[0][0] as FormData;
    expect(accepted.get("accepted")).toBe("true");
    expect(accepted.get("termsAcknowledged")).toBe("true");
    expect(accepted.get("termsHash")).toBe(hash);

    const decline = forms.find((form) => form.id !== "aceitar-condicoes")!;
    fireEvent.submit(decline);
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    const declined = confirm.mock.calls[1][0] as FormData;
    expect(declined.get("accepted")).toBe("false");
    expect(declined.get("termsHash")).toBe(hash);
  });

  it("seleção anterior à versão 2.0 segue sem hash", () => {
    const { container } = render(
      <SubstituteConditions
        offer={uti}
        substitutionId={substitutionId}
        confirm={vi.fn()}
      />,
    );
    expect(container.querySelector('input[name="termsHash"]')).toBeNull();
    expect(
      screen.queryByRole("region", { name: "Versão das condições" }),
    ).not.toBeInTheDocument();
  });
});

describe("S03 · a coordenação decide sobre a mesma versão", () => {
  const decide = vi.fn<(data: FormData) => void>();
  const actions = {
    ...(Object.fromEntries(
      [
        "apply",
        "withdrawApplication",
        "cancelOffer",
        "reportCompletion",
        "confirmCompletion",
        "disputeCompletion",
        "submitEvaluation",
        "cancelConfirmedSubstitution",
        "substituteWithdrawal",
      ].map((name) => [name, vi.fn()]),
    ) as unknown as Omit<ShiftDetailActions, "decideSubstitution">),
    decideSubstitution: decide,
  } satisfies ShiftDetailActions;
  const detail = (termsHash: string | null) =>
    render(
      <ShiftDetail
        offer={{ ...uti, status: "selection_in_progress" }}
        viewerId="00000000-0000-4000-8000-000000000099"
        isApprover
        ownerTermsAcknowledged={false}
        applications={[]}
        substitution={{
          id: substitutionId,
          status: "pending_institutional_approval",
          owner_id: ownerId,
          substitute_id: viewerId,
          confirmation_deadline: "2026-10-10T18:00:00.000Z",
          terms_sha256: termsHash,
        }}
        hasAgreementDocument={false}
        hasEvaluated={false}
        occurrences={[]}
        now={now}
        actions={actions}
      />,
    );

  beforeEach(() => vi.clearAllMocks());

  it("aprovar e rejeitar enviam o hash exibido", async () => {
    detail(hash);
    expect(screen.getByText(`sha256 ${hash}`)).toBeVisible();
    for (const label of ["Aprovar", "Rejeitar"]) {
      fireEvent.click(screen.getByRole("button", { name: label }));
    }
    await waitFor(() => expect(decide).toHaveBeenCalledTimes(2));
    const sent = decide.mock.calls.map(([data]) => data);
    expect(sent.map((data) => data.get("approved"))).toEqual(["true", "false"]);
    expect(sent.map((data) => data.get("termsHash"))).toEqual([hash, hash]);
  });

  it("pendência anterior à versão 2.0 decide sem hash", () => {
    const { container } = detail(null);
    expect(container.querySelector('input[name="termsHash"]')).toBeNull();
    expect(screen.queryByText(/^sha256 /)).not.toBeInTheDocument();
  });
});

describe("ações de servidor", () => {
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    data.set("commandId", "10000000-0000-4000-8000-000000000001");
    data.set("targetId", substitutionId);
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  };
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.single.mockResolvedValue({
      data: { result_id: substitutionId },
      error: null,
    });
  });

  it("o aceite leva o hash exibido ao banco", async () => {
    await confirmSubstitutionAction(
      form({ accepted: "true", termsAcknowledged: "true", termsHash: hash }),
    );
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        command: "confirm_substitution",
        payload: {
          accepted: true,
          terms_acknowledged: true,
          terms_hash: hash,
        },
      }),
    );
  });

  it("a decisão leva o hash exibido ao banco", async () => {
    await decideSubstitutionAction(form({ approved: "true", termsHash: hash }));
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        command: "decide_substitution",
        payload: { approved: true, terms_hash: hash },
      }),
    );
  });

  it("sem hash, o pedido segue como antes e o banco decide", async () => {
    await decideSubstitutionAction(form({ approved: "false" }));
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ payload: { approved: false } }),
    );
  });

  it("recusa hash fora do formato antes de chegar ao banco", async () => {
    await expect(
      confirmSubstitutionAction(
        form({ accepted: "true", termsAcknowledged: "true", termsHash: "x" }),
      ),
    ).rejects.toThrow();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it.each([
    "A versão das condições não corresponde à registrada na seleção",
    "As condições do plantão mudaram depois da seleção",
  ])("versão divergente volta como aviso próprio: %s", async (message) => {
    mocks.single.mockResolvedValue({ data: null, error: { message } });
    await expect(
      confirmSubstitutionAction(
        form({ accepted: "true", termsAcknowledged: "true", termsHash: hash }),
      ),
    ).rejects.toThrow("/plantoes?feedback=terms_changed");
  });
});

describe("conferência dos termos congelados antes da tela", () => {
  const offerId = uti.id;
  const text = JSON.stringify({
    document_type: "Condições do repasse apresentadas para aceite",
    schema_version: "1.0",
    substitution_id: substitutionId,
    offer_id: offerId,
    owner_id: ownerId,
    substitute_id: viewerId,
    selected_at: "2026-10-10T08:50:00.000000Z",
    group: {
      id: "20000000-0000-4000-8000-000000000001",
      name: "Plantonistas UTI",
      institution_name: "Hospital Exemplo",
      requires_approval: true,
    },
    terms: {
      starts_at: "2026-10-10T22:00:00.000000Z",
      ends_at: "2026-10-11T10:00:00.000000Z",
      sector: "UTI Adulto",
      value_cents: 120000,
      payment_terms: "Quem repassa paga a quem assume até 09/11/2026.",
      payment_due_date: "2026-11-09",
      notes: "Passagem às 18h45 na sala 3.",
    },
  });
  const sha = createHash("sha256").update(text).digest("hex");

  it("monta a tela só com o conteúdo que gerou o hash", () => {
    const shown = displayedTerms(
      { id: substitutionId, terms_sha256: sha, terms_content_text: text },
      { ...uti, notes: "Texto atual", valueCents: 1 },
    );
    expect(shown?.sha256).toBe(sha);
    expect(shown?.offer).toMatchObject({
      id: offerId,
      notes: "Passagem às 18h45 na sala 3.",
      valueCents: 120000,
      paymentTerms: "Quem repassa paga a quem assume até 09/11/2026.",
      institutionName: "Hospital Exemplo",
      requiresApproval: true,
    });
  });

  it("seleção anterior à versão 2.0 não tem termos", () => {
    expect(displayedTerms({ id: substitutionId }, uti)).toBeNull();
  });

  it.each([
    ["hash divergente", { terms_sha256: "0".repeat(64) }],
    ["outra substituição", { id: "40000000-0000-4000-8000-000000000002" }],
    ["texto ausente", { terms_content_text: null }],
  ])("não exibe termos com %s", (_, change) => {
    expect(() =>
      displayedTerms(
        {
          id: substitutionId,
          terms_sha256: sha,
          terms_content_text: text,
          ...change,
        },
        uti,
      ),
    ).toThrow("Não foi possível conferir as condições registradas");
  });
});
