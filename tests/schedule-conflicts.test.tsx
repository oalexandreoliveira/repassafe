import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { now, ownerId, uti, viewerId } from "@/app/dev/telas/fixtures";
import { SubstituteConditions } from "@/components/screens/conditions-confirmation";
import {
  ShiftDetail,
  type ShiftDetailActions,
} from "@/components/screens/shift-detail";
import type { AgendaShift } from "@/features/agenda/model";
import { shiftsOverlapping } from "@/features/agenda/model";

const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/agenda", () => ({ loadAgendaShifts: mocks.load }));
import { findScheduleConflicts } from "@/lib/shifts/conflicts";
import { ScheduleConflictNotice } from "@/components/schedule-conflict-notice";

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

const at = (date: string, time: string) =>
  new Date(`${date}T${time}:00-03:00`).toISOString();
const shift = (overrides: Partial<AgendaShift>): AgendaShift => ({
  key: "personal:a",
  source: "personal",
  id: "a",
  href: "/agenda/a",
  paymentHref: "/agenda/a",
  kind: "own",
  startsAt: at("2026-12-10", "19:00"),
  endsAt: at("2026-12-11", "07:00"),
  title: "UTI · Hospital",
  valueCents: null,
  dueDate: null,
  counterparty: "",
  cancelled: false,
  settled: false,
  settledCents: null,
  reported: false,
  ...overrides,
});
const offer = {
  startsAt: at("2026-12-11", "01:00"),
  endsAt: at("2026-12-11", "13:00"),
};

it("aponta só plantões de trabalho que se sobrepõem ao horário", () => {
  const result = shiftsOverlapping(
    [
      shift({ key: "own" }),
      shift({ key: "took", kind: "took", source: "mural" }),
      shift({ key: "passed", kind: "passed" }),
      shift({ key: "cancelled", cancelled: true }),
      shift({
        key: "adjacent",
        startsAt: at("2026-12-11", "13:00"),
        endsAt: at("2026-12-11", "19:00"),
      }),
      shift({
        key: "earlier",
        startsAt: at("2026-12-10", "07:00"),
        endsAt: at("2026-12-10", "19:00"),
      }),
    ],
    offer,
  );
  expect(result.map((item) => item.key)).toEqual(["own", "took"]);
});

it("lê o mês anterior para plantões que atravessam a virada", async () => {
  mocks.load.mockResolvedValue({
    shifts: [
      shift({
        key: "virada",
        startsAt: at("2026-11-30", "19:00"),
        endsAt: at("2026-12-01", "07:00"),
      }),
    ],
    failed: false,
  });
  const conflicts = await findScheduleConflicts(
    { supabase: {}, userId: "me", profile: {} } as never,
    { startsAt: at("2026-12-01", "06:00"), endsAt: at("2026-12-01", "18:00") },
  );
  expect(mocks.load.mock.calls.map(([, month]) => month).sort()).toEqual([
    "2026-11",
    "2026-12",
  ]);
  // O mesmo plantão lido em dois meses aparece uma vez.
  expect(conflicts.map((item) => item.key)).toEqual(["virada"]);
});

it("falha na leitura da agenda não mostra aviso nem impede a tela", async () => {
  mocks.load.mockRejectedValue(new Error("unavailable"));
  await expect(
    findScheduleConflicts(
      { supabase: {}, userId: "me", profile: {} } as never,
      offer,
    ),
  ).resolves.toEqual([]);
});

it("o aviso nomeia o plantão sobreposto e a ação, com link para conferir", () => {
  render(
    <ScheduleConflictNotice
      action="se candidatar"
      conflicts={[
        {
          key: "personal:a",
          title: "UTI · Hospital",
          startsAt: at("2026-12-10", "19:00"),
          endsAt: at("2026-12-11", "07:00"),
          href: "/agenda/a",
        },
      ]}
    />,
  );
  expect(
    screen.getByText("Horário sobreposto a outro plantão seu"),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "UTI · Hospital" })).toHaveAttribute(
    "href",
    "/agenda/a",
  );
  expect(
    screen.getByText("19:00 – 07:00", { exact: false }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Confira sua agenda antes de se candidatar."),
  ).toBeInTheDocument();
});

it("sem sobreposição, nada é mostrado", () => {
  const { container } = render(
    <ScheduleConflictNotice action="aceitar" conflicts={[]} />,
  );
  expect(container).toBeEmptyDOMElement();
});

describe("telas do fluxo", () => {
  const conflicts = [
    {
      key: "personal:a",
      title: "UTI · Hospital",
      startsAt: uti.startsAt,
      endsAt: uti.endsAt,
      href: "/agenda/a",
    },
  ];
  const actions = Object.fromEntries(
    [
      "apply",
      "withdrawApplication",
      "cancelOffer",
      "decideSubstitution",
      "reportCompletion",
      "confirmCompletion",
      "disputeCompletion",
      "submitEvaluation",
      "cancelConfirmedSubstitution",
      "substituteWithdrawal",
    ].map((name) => [name, vi.fn()]),
  ) as unknown as ShiftDetailActions;
  const detail = (viewer: string) =>
    render(
      <ShiftDetail
        offer={uti}
        viewerId={viewer}
        isApprover={false}
        ownerTermsAcknowledged={false}
        applications={[]}
        hasAgreementDocument={false}
        hasEvaluated={false}
        occurrences={[]}
        scheduleConflicts={conflicts}
        now={now}
        actions={actions}
      />,
    );

  it("quem pode se candidatar vê o aviso antes de candidatar-se", () => {
    detail(viewerId);
    expect(
      screen.getByText("Confira sua agenda antes de se candidatar."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Candidatar-me" })).toBeEnabled();
  });

  it("o titular não vê aviso de candidatura", () => {
    detail(ownerId);
    expect(screen.queryByText(/Horário sobreposto/)).not.toBeInTheDocument();
  });

  it("o substituto vê o aviso antes de aceitar as condições", () => {
    render(
      <SubstituteConditions
        offer={uti}
        substitutionId="sub"
        confirm={vi.fn()}
        scheduleConflicts={conflicts}
      />,
    );
    expect(
      screen.getByText("Confira sua agenda antes de aceitar."),
    ).toBeInTheDocument();
  });
});
