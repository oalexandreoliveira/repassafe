import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocked = vi.hoisted(() => ({
  identity: null as null | {
    userId: string;
    supabase: { rpc: ReturnType<typeof vi.fn> };
  },
  admin: { rpc: vi.fn() },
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
vi.mock("@/lib/security/rate-limit", () => ({
  enforceRateLimit: (...args: unknown[]) => mocked.rateLimit(...args),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocked.revalidate }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/grupos",
  useRouter: () => ({ replace: vi.fn() }),
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@/app/grupos/actions", () => {
  const idle = async (previous: unknown) => previous;
  return {
    createGroupAction: idle,
    renameGroupAction: idle,
    createInviteAction: idle,
    groupCommandAction: idle,
    joinGroupAction: idle,
  };
});
vi.mock("@/components/admin-action-form", () => ({
  AdminActionForm: ({
    actionName,
    children,
  }: {
    actionName: string;
    children: React.ReactNode;
  }) => <form data-action={actionName}>{children}</form>,
}));

import { GroupRequestQueue } from "@/components/admin-group-requests";
import { GroupRequestScreen } from "@/components/screens/group-request";
import { GroupDetailScreen, GroupsScreen } from "@/components/screens/groups";
import { notificationPresentation } from "@/components/screens/notifications-list";
import {
  cancelGroupRequestAction,
  groupRequestAction,
} from "@/app/grupos/pedir/actions";
import {
  approveGroupRequestAction,
  rejectGroupRequestAction,
} from "@/app/admin/group-request-actions";
import { AdminNotice } from "@/features/admin/notice";
import {
  groupRequestErrorMessage,
  groupRequestSchema,
  type GroupRequest,
} from "@/features/groups/requests";
import { PATIENT_DATA_NOTICE } from "@/features/shifts/copy";

const userRpc = vi.fn();
beforeEach(() => {
  mocked.identity = { userId: "user-1", supabase: { rpc: userRpc } };
  mocked.rateLimit.mockResolvedValue(undefined);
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

const valid = {
  institutionName: " Hospital Exemplo ",
  city: "Fortaleza",
  uf: "CE",
  groupName: "Emergência adulto",
  requesterFunction: "Coordenação médica da emergência",
  institutionalContact: "(85) 3000-0000",
  requiresApproval: "yes",
  notes: "  ",
  confirm: "on",
};

const request = (overrides: Partial<GroupRequest>): GroupRequest => ({
  id: "7f6c3b1e-0000-4000-8000-000000000201",
  institution_name: "Hospital Exemplo",
  city: "Fortaleza",
  uf: "CE",
  group_name: "Emergência adulto",
  requires_approval: true,
  status: "requested",
  requested_at: "2026-12-02T13:00:00.000Z",
  decided_at: null,
  decision_reason: null,
  group_id: null,
  final_group_name: null,
  final_institution_name: null,
  ...overrides,
});

describe("pedido de grupo: validação", () => {
  it("normaliza os campos e converte a escolha de aprovação", () => {
    const parsed = groupRequestSchema.parse(valid);
    expect(parsed.institutionName).toBe("Hospital Exemplo");
    expect(parsed.requiresApproval).toBe(true);
    expect(parsed.notes).toBeNull();
    expect(
      groupRequestSchema.parse({ ...valid, requiresApproval: "no" })
        .requiresApproval,
    ).toBe(false);
  });

  it("nomeia o problema de cada campo", () => {
    const result = groupRequestSchema.safeParse({
      ...valid,
      uf: "XX",
      groupName: "UT",
      confirm: undefined,
      notes: "x".repeat(501),
    });
    expect(result.success).toBe(false);
    const messages = Object.fromEntries(
      result.error!.issues.map((issue) => [issue.path[0], issue.message]),
    );
    expect(messages.uf).toBe("Selecione a UF.");
    expect(messages.groupName).toContain("3 a 80 caracteres");
    expect(messages.confirm).toContain("autorização da instituição");
    expect(messages.notes).toBe("Use até 500 caracteres.");
  });

  it("traduz as recusas do banco para a próxima ação", () => {
    expect(
      groupRequestErrorMessage("Você já tem 3 pedidos em análise"),
    ).toContain("cancele um deles");
    expect(
      groupRequestErrorMessage(
        "Já existe um pedido em análise para este grupo",
      ),
    ).toContain("Aguarde a decisão");
    expect(groupRequestErrorMessage("erro qualquer")).toBe(
      "Não foi possível enviar o pedido agora. Tente novamente.",
    );
  });
});

describe("pedido de grupo: ações de quem pede", () => {
  it("devolve os erros por campo e o que foi digitado", async () => {
    const state = await groupRequestAction(
      {},
      form({ ...valid, city: "", confirm: "" }),
    );
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.city).toBe("Informe a cidade da instituição.");
    expect(state.fieldErrors?.confirm).toBeDefined();
    expect(state.values?.institutionName).toBe(" Hospital Exemplo ");
    expect(state.attempt).toBe(1);
    expect(userRpc).not.toHaveBeenCalled();
  });

  it("envia o pedido ao banco e volta para Meus grupos", async () => {
    userRpc.mockResolvedValue({ data: "id", error: null });
    await expect(groupRequestAction({}, form(valid))).rejects.toThrow(
      "redirect:/grupos?pedido=enviado",
    );
    expect(userRpc).toHaveBeenCalledWith("group_request_submit", {
      input: {
        institution_name: "Hospital Exemplo",
        city: "Fortaleza",
        uf: "CE",
        group_name: "Emergência adulto",
        requester_function: "Coordenação médica da emergência",
        institutional_contact: "(85) 3000-0000",
        requires_approval: true,
        notes: null,
      },
    });
  });

  it("mostra a recusa do banco sem perder o formulário", async () => {
    userRpc.mockResolvedValue({
      data: null,
      error: { message: "Você já tem 3 pedidos em análise" },
    });
    const state = await groupRequestAction({ attempt: 2 }, form(valid));
    expect(state.message).toContain("3 pedidos em análise");
    expect(state.values?.groupName).toBe("Emergência adulto");
    expect(state.attempt).toBe(3);
  });

  it("cancela o pedido e avisa o resultado", async () => {
    userRpc.mockResolvedValue({ data: null, error: null });
    await expect(
      cancelGroupRequestAction(
        form({ id: "7f6c3b1e-0000-4000-8000-000000000201" }),
      ),
    ).rejects.toThrow("redirect:/grupos?pedido=cancelado");
    await expect(cancelGroupRequestAction(form({ id: "x" }))).rejects.toThrow(
      "redirect:/grupos?pedido=falhou",
    );
    userRpc.mockResolvedValue({ data: null, error: { message: "Nenhum" } });
    await expect(
      cancelGroupRequestAction(
        form({ id: "7f6c3b1e-0000-4000-8000-000000000201" }),
      ),
    ).rejects.toThrow("redirect:/grupos?pedido=falhou");
  });
});

describe("pedido de grupo: decisão da administração", () => {
  const approval = {
    id: "7f6c3b1e-0000-4000-8000-000000000201",
    institutionId: "new",
    institutionName: "Hospital Exemplo (Fortaleza/CE)",
    groupName: "Emergência adulto",
    requiresApproval: "true",
  };

  it("cria a instituição nova com o nome conferido", async () => {
    mocked.admin.rpc.mockResolvedValue({ data: {}, error: null });
    await approveGroupRequestAction(form(approval));
    expect(mocked.admin.rpc).toHaveBeenCalledWith("group_request_approve", {
      request_ref: approval.id,
      actor: "admin-1",
      institution_ref: null,
      new_institution_name: "Hospital Exemplo (Fortaleza/CE)",
      final_group_name: "Emergência adulto",
      final_requires_approval: true,
    });
    expect(mocked.rateLimit).toHaveBeenCalled();
  });

  it("usa a instituição existente sem nome novo", async () => {
    mocked.admin.rpc.mockResolvedValue({ data: {}, error: null });
    await approveGroupRequestAction(
      form({
        ...approval,
        institutionId: "7f6c3b1e-0000-4000-8000-000000000100",
        requiresApproval: "false",
      }),
    );
    expect(mocked.admin.rpc).toHaveBeenCalledWith(
      "group_request_approve",
      expect.objectContaining({
        institution_ref: "7f6c3b1e-0000-4000-8000-000000000100",
        new_institution_name: null,
        final_requires_approval: false,
      }),
    );
  });

  it("exige o nome quando a instituição é nova", async () => {
    await expect(
      approveGroupRequestAction(form({ ...approval, institutionName: " " })),
    ).rejects.toThrow();
    expect(mocked.admin.rpc).not.toHaveBeenCalled();
  });

  it("repassa à equipe a regra do banco que recusou a decisão", async () => {
    mocked.admin.rpc.mockResolvedValue({
      data: null,
      error: {
        message: "Já existe um grupo ativo com este nome nesta instituição",
      },
    });
    const failure = approveGroupRequestAction(form(approval));
    await expect(failure).rejects.toBeInstanceOf(AdminNotice);
    await expect(failure).rejects.toThrow(
      "Já existe um grupo ativo com este nome nesta instituição.",
    );
    mocked.admin.rpc.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });
    await expect(approveGroupRequestAction(form(approval))).rejects.toThrow(
      "Não foi possível aprovar o pedido.",
    );
  });

  it("recusa só com motivo", async () => {
    await expect(
      rejectGroupRequestAction(form({ id: approval.id, reason: "curto" })),
    ).rejects.toThrow();
    mocked.admin.rpc.mockResolvedValue({ data: null, error: null });
    await rejectGroupRequestAction(
      form({ id: approval.id, reason: "  Não confirmamos a função.  " }),
    );
    expect(mocked.admin.rpc).toHaveBeenCalledWith("group_request_reject", {
      request_ref: approval.id,
      actor: "admin-1",
      reason: "Não confirmamos a função.",
    });
  });
});

describe("pedido de grupo: telas", () => {
  const noop = async (state: object) => state;

  it("mostra o formulário com orientação em cada campo", () => {
    render(<GroupRequestScreen eligible action={noop} />);
    expect(
      screen.getByRole("heading", { name: "Como funciona" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Instituição")).toBeRequired();
    expect(screen.getByLabelText("UF")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Contato da instituição para confirmação"),
    ).toHaveAccessibleDescription(/Não use um contato pessoal/);
    expect(
      screen.getByLabelText("Observações (opcional)"),
    ).toHaveAccessibleDescription(new RegExp(PATIENT_DATA_NOTICE.slice(0, 30)));
    expect(
      screen.getByRole("button", { name: "Enviar pedido" }),
    ).toBeInTheDocument();
  });

  it("orienta quem ainda não tem cadastro aprovado", () => {
    render(<GroupRequestScreen eligible={false} action={noop} />);
    expect(screen.queryByRole("button", { name: "Enviar pedido" })).toBeNull();
    expect(
      screen.getByRole("link", { name: "Ver meu cadastro" }),
    ).toHaveAttribute("href", "/cadastro/completar");
  });

  it("lista os pedidos com situação, motivo e próxima ação", () => {
    render(
      <GroupsScreen
        approved
        canPublish
        overview={{ eligible: true, groups: [] }}
        requests={{
          eligible: true,
          requests: [
            request({}),
            request({
              id: "7f6c3b1e-0000-4000-8000-000000000202",
              group_name: "UTI adulto",
              status: "approved",
              decided_at: "2026-12-02T15:00:00.000Z",
              group_id: "7f6c3b1e-0000-4000-8000-000000000003",
              final_group_name: "UTI adulto",
            }),
            request({
              id: "7f6c3b1e-0000-4000-8000-000000000203",
              group_name: "Pediatria",
              status: "rejected",
              decided_at: "2026-12-02T15:00:00.000Z",
              decision_reason: "Não confirmamos a função com a instituição.",
            }),
          ],
        }}
        cancelRequestAction={async () => {}}
      />,
    );
    const section = screen.getByRole("region", {
      name: "Pedidos de grupo institucional",
    });
    expect(
      within(section).getByRole("link", { name: "Pedir grupo institucional" }),
    ).toHaveAttribute("href", "/grupos/pedir");
    expect(within(section).getByText("Em análise")).toBeInTheDocument();
    expect(within(section).getByText("Grupo criado")).toBeInTheDocument();
    expect(within(section).getByText("Não aprovado")).toBeInTheDocument();
    expect(
      within(section).getByText("Não confirmamos a função com a instituição."),
    ).toBeInTheDocument();
    expect(
      within(section).getByRole("link", { name: "Abrir o grupo UTI adulto" }),
    ).toHaveAttribute("href", "/grupos/7f6c3b1e-0000-4000-8000-000000000003");
    expect(
      within(section).getAllByRole("button", { name: "Cancelar pedido" }),
    ).toHaveLength(1);
  });

  it("não oferece o pedido a quem não pode pedir e não tem pedidos", () => {
    render(
      <GroupsScreen
        approved={false}
        canPublish={false}
        overview={{ eligible: false, groups: [] }}
        requests={{ eligible: false, requests: [] }}
      />,
    );
    expect(
      screen.queryByRole("region", { name: "Pedidos de grupo institucional" }),
    ).toBeNull();
  });

  it("leva o aprovador a pedir a inclusão de médicos", () => {
    render(
      <GroupDetailScreen
        detail={{
          eligible: true,
          role: "approver",
          group: {
            id: "7f6c3b1e-0000-4000-8000-000000000003",
            name: "UTI adulto",
            kind: "institutional",
            active: true,
            requires_approval: true,
            created_at: "2026-11-22T15:00:00.000Z",
            institution_name: "Hospital Exemplo",
          },
        }}
        approved
        canPublish
        preview
      />,
    );
    expect(
      screen.getByRole("link", { name: "Pedir inclusão de médicos" }),
    ).toHaveAttribute("href", "/suporte");
  });

  it("a notificação de aprovação abre o grupo", () => {
    expect(notificationPresentation("group_request.approved").cta).toBe(
      "Abrir grupo",
    );
  });
});

describe("pedido de grupo: fila da administração", () => {
  const item = {
    ...request({}),
    requester_function: "Coordenação médica",
    institutional_contact: "rh@hospital.test",
    notes: "Escala com 12 médicos",
    requester: {
      id: "user-1",
      display_name: "Ana Souza",
      role: "doctor",
      status: "approved",
      crm_number: "12345",
      crm_state: "CE",
      email: "ana@test.invalid",
      eligible: true,
    },
  };

  it("mostra o que a equipe precisa conferir e sugere a instituição existente", () => {
    render(
      <GroupRequestQueue
        items={[item]}
        institutions={[
          {
            id: "7f6c3b1e-0000-4000-8000-000000000100",
            name: "hospital exemplo",
          },
        ]}
      />,
    );
    expect(
      screen.getByText("Ana Souza · Médico · CRM 12345/CE · ana@test.invalid"),
    ).toBeInTheDocument();
    expect(screen.getByText("rh@hospital.test")).toBeInTheDocument();
    expect(screen.getByLabelText("Instituição")).toHaveValue(
      "7f6c3b1e-0000-4000-8000-000000000100",
    );
    expect(
      screen.getByRole("button", { name: "Aprovar e criar grupo" }),
    ).toBeEnabled();
  });

  it("bloqueia a aprovação quando o cadastro não está vigente", () => {
    render(
      <GroupRequestQueue
        items={[{ ...item, requester: { ...item.requester, eligible: false } }]}
        institutions={[]}
      />,
    );
    expect(screen.getByLabelText("Instituição")).toHaveValue("new");
    expect(
      screen.getByRole("button", { name: "Aprovar e criar grupo" }),
    ).toBeDisabled();
    expect(screen.getByText(/a aprovação será recusada/)).toBeInTheDocument();
  });
});
