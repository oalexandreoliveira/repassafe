import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ identity: vi.fn(), admin: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getVerifiedIdentity: mocks.identity }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mocks.admin }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(path);
  },
}));
import { getShiftDetails } from "@/lib/shifts/data";

// Item 8 da revisão de 10/11: verificação vencida ou cadastro em revalidação não
// impedem as partes de abrir e encerrar o repasse já acordado.
const revalidate = "/cadastro/completar?proximo=%2Fplantoes%2Foffer";
const expired = "2000-01-01";

function query(data: unknown) {
  const result = { data, error: null };
  const chain: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) =>
      Promise.resolve(result).then(resolve),
  };
  for (const method of [
    "select",
    "eq",
    "order",
    "limit",
    "single",
    "maybeSingle",
  ])
    chain[method] = () => chain;
  return chain;
}

function setIdentity(
  userId: string,
  profile: { status: string; verification_valid_until: string | null },
  offer: unknown = { owner_id: "owner", group_id: "group" },
) {
  mocks.identity.mockResolvedValue({
    userId,
    supabase: {
      from: (table: string) =>
        query(
          {
            profiles: { display_name: "Pessoa", role: "doctor", ...profile },
            shift_offers: offer,
            shift_applications: [],
            substitutions: [
              { id: "sub", owner_id: "owner", substitute_id: "substitute" },
            ],
            shift_agreements: null,
            shift_completions: null,
            shift_occurrences: [],
            shift_evaluations: [],
            group_memberships: null,
          }[table],
        ),
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.admin.mockReturnValue({ from: () => query([]) });
});

it("titular com verificação vencida abre o próprio repasse", async () => {
  setIdentity("owner", {
    status: "approved",
    verification_valid_until: expired,
  });
  const result = await getShiftDetails("offer", { parties: true });
  expect(result?.offer).toEqual({ owner_id: "owner", group_id: "group" });
});

it("substituto em revalidação abre o repasse que assumiu", async () => {
  setIdentity("substitute", {
    status: "pending",
    verification_valid_until: expired,
  });
  const result = await getShiftDetails("offer", { parties: true });
  expect(result?.substitutions[0].substitute_id).toBe("substitute");
});

it("quem não é parte e está com a verificação vencida precisa revalidar", async () => {
  setIdentity("other", {
    status: "approved",
    verification_valid_until: expired,
  });
  await expect(getShiftDetails("offer", { parties: true })).rejects.toThrow(
    revalidate,
  );
});

it("cadastro pendente sem acesso à oferta é levado a completar o cadastro", async () => {
  setIdentity(
    "other",
    { status: "pending", verification_valid_until: null },
    null,
  );
  await expect(getShiftDetails("offer", { parties: true })).rejects.toThrow(
    revalidate,
  );
});

it("parte suspensa não abre o repasse", async () => {
  setIdentity("owner", {
    status: "suspended",
    verification_valid_until: "2099-01-01",
  });
  await expect(getShiftDetails("offer", { parties: true })).rejects.toThrow(
    revalidate,
  );
});

it("telas que iniciam compromissos mantêm a exigência de verificação vigente", async () => {
  setIdentity("owner", {
    status: "approved",
    verification_valid_until: expired,
  });
  await expect(getShiftDetails("offer")).rejects.toThrow(revalidate);
});
