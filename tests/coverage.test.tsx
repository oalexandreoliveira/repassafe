import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isUrgent,
  startsInLabel,
  type Coverage,
} from "@/features/coverage/model";

vi.mock("server-only", () => ({}));
import { loadCoverage } from "@/lib/coverage";
import { CoverageScreen } from "@/components/screens/coverage";

afterEach(cleanup);

// 03/12/2026, 10h em Fortaleza.
const now = new Date("2026-12-03T13:00:00.000Z");
const at = (date: string, time: string) =>
  new Date(`${date}T${time}:00-03:00`).toISOString();

describe("prazos", () => {
  it.each([
    [at("2026-12-03", "19:00"), "Começa hoje às 19:00"],
    [at("2026-12-04", "07:00"), "Começa amanhã às 07:00"],
    [at("2026-12-06", "19:00"), "Começa em 3 dias"],
    [at("2026-12-03", "09:00"), "Já começou"],
  ])("%s → %s", (startsAt, label) => {
    expect(startsInLabel(startsAt, now)).toBe(label);
  });

  it("decisão é urgente quando o plantão começa em menos de 24 horas", () => {
    expect(isUrgent(at("2026-12-04", "09:59"), now)).toBe(true);
    expect(isUrgent(at("2026-12-04", "10:01"), now)).toBe(false);
  });
});

type Call = {
  table: string;
  head: boolean;
  filters: [string, string, unknown][];
};
function client(
  responses: (call: Call) => {
    data?: unknown;
    count?: number;
    error?: unknown;
  },
) {
  const calls: Call[] = [];
  return {
    calls,
    supabase: {
      from(table: string) {
        const call: Call = { table, head: false, filters: [] };
        calls.push(call);
        const chain: Record<string, unknown> = {
          select: (_columns: string, options?: { head?: boolean }) => {
            call.head = Boolean(options?.head);
            return chain;
          },
          then: (resolve: (value: unknown) => unknown) =>
            Promise.resolve({ error: null, ...responses(call) }).then(resolve),
        };
        for (const method of ["eq", "in", "gt", "lt", "order"])
          chain[method] = (column: string, value: unknown) => {
            call.filters.push([method, column, value]);
            return chain;
          };
        return chain;
      },
    },
  };
}
const has = (call: Call, column: string) =>
  call.filters.some(([, name]) => name === column);

describe("carregamento", () => {
  it("sem vínculo de aprovação, não consulta mais nada", async () => {
    const { supabase, calls } = client(() => ({ data: [] }));
    const coverage = await loadCoverage(supabase as never, "me", now);
    expect(coverage.groups).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0].filters).toContainEqual(["eq", "role", "approver"]);
  });

  it("junta decisões do mural e de acordos, ignora repasse do mural já iniciado e soma confirmados", async () => {
    const { supabase } = client((call) => {
      if (call.table === "group_memberships")
        return {
          data: [
            {
              group_id: "g1",
              groups: {
                name: "Plantão UTI",
                institutions: [{ name: "Hospital Geral" }],
              },
            },
          ],
        };
      if (call.table === "substitutions" && call.head) return { count: 2 };
      if (call.table === "substitutions")
        return {
          data: [
            { id: "s1", offer_id: "o1" },
            { id: "s2", offer_id: "o2" },
          ],
        };
      if (call.table === "external_agreements" && call.head)
        return { count: 1 };
      if (call.table === "external_agreements")
        return {
          data: [
            {
              id: "x1",
              group_id: "g1",
              location: "Hospital",
              sector: "Clínica",
              starts_at: at("2026-12-03", "19:00"),
              ends_at: at("2026-12-04", "07:00"),
            },
            {
              id: "x2",
              group_id: "g1",
              location: "Hospital",
              sector: "",
              starts_at: at("2026-12-02", "19:00"),
              ends_at: at("2026-12-03", "07:00"),
            },
          ],
        };
      if (call.table === "shift_agreements")
        return {
          data: [
            { id: "a1", substitution_id: "s9" },
            { id: "a2", substitution_id: "s8" },
          ],
        };
      if (call.table === "shift_offers" && has(call, "id"))
        return {
          data: [
            {
              id: "o1",
              group_id: "g1",
              starts_at: at("2026-12-05", "19:00"),
              ends_at: at("2026-12-06", "07:00"),
              sector: "UTI",
              status: "selection_in_progress",
            },
            {
              id: "o2",
              group_id: "g1",
              starts_at: at("2026-12-03", "07:00"),
              ends_at: at("2026-12-03", "19:00"),
              sector: "UTI",
              status: "selection_in_progress",
            },
          ],
        };
      return {
        data: [
          {
            id: "o3",
            group_id: "g1",
            starts_at: at("2026-12-08", "07:00"),
            ends_at: at("2026-12-08", "19:00"),
            sector: "Emergência",
            status: "open_emergency",
          },
        ],
      };
    });
    const coverage = await loadCoverage(supabase as never, "me", now);
    expect(coverage.pending.map((item) => item.key)).toEqual([
      "registered:x2",
      "registered:x1",
      "mural:s1",
    ]);
    expect(coverage.pending[0].title).toBe("Hospital");
    expect(coverage.pending[2]).toMatchObject({
      title: "UTI · Hospital Geral",
      groupName: "Plantão UTI",
      href: "/plantoes/o1",
    });
    expect(coverage.open).toEqual([
      expect.objectContaining({
        title: "Emergência · Hospital Geral",
        groupName: "Plantão UTI",
        offerStatus: "open_emergency",
        href: "/plantoes/o3",
      }),
    ]);
    expect(coverage.confirmed).toBe(3);
    expect(coverage.failed).toBe(false);
  });
});

describe("tela", () => {
  const coverage: Coverage = {
    groups: [{ id: "g1", name: "Plantão UTI" }],
    pending: [
      {
        key: "mural:s1",
        source: "mural",
        title: "UTI · Hospital Geral",
        groupName: "Plantão UTI",
        startsAt: at("2026-12-03", "19:00"),
        endsAt: at("2026-12-04", "07:00"),
        href: "/plantoes/o1",
      },
    ],
    open: [],
    confirmed: 4,
    failed: false,
  };

  it("mostra decisões com prazo, plantões sem substituto e confirmados", () => {
    render(<CoverageScreen coverage={coverage} now={now} />);
    const pending = screen.getByRole("region", {
      name: "Aguardando sua decisão (1)",
    });
    expect(
      within(pending).getByText("Começa hoje às 19:00"),
    ).toBeInTheDocument();
    expect(
      within(pending).getByText("Em aprovação institucional"),
    ).toBeInTheDocument();
    expect(within(pending).getByText("Repasse do mural")).toBeInTheDocument();
    expect(
      screen.getByText(/Nenhum plantão dos seus grupos está aberto/),
    ).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(
      screen.getByText(/Grupo em que você é aprovador: Plantão UTI/),
    ).toBeInTheDocument();
  });

  it("sem decisões, explica onde elas aparecem", () => {
    render(
      <CoverageScreen coverage={{ ...coverage, pending: [] }} now={now} />,
    );
    expect(screen.getByText("Nenhuma decisão pendente")).toBeInTheDocument();
  });
});

describe("atalho no mural", () => {
  it("aparece só para quem aprova em algum grupo", async () => {
    const { ShiftMural } = await import("@/components/screens/shift-mural");
    const props = {
      items: [],
      totalCount: 0,
      groupsCount: 1,
      unread: false,
      canPublish: true,
      filter: "todos" as const,
      now,
    };
    const { rerender } = render(<ShiftMural {...props} />);
    expect(
      screen.queryByRole("link", { name: /Ver cobertura/ }),
    ).not.toBeInTheDocument();
    rerender(<ShiftMural {...props} isApprover />);
    expect(
      screen.getByRole("link", { name: "Ver cobertura dos grupos que aprovo" }),
    ).toHaveAttribute("href", "/cobertura");
  });
});
