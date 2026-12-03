import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgendaShift } from "@/features/agenda/model";
import {
  buildAgendaYear,
  buildPaymentsCsv,
  csvAmount,
  parseReportYear,
} from "@/features/agenda/report";

const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/agenda", () => ({
  requireAgendaUser: async () => ({ userId: "me" }),
  loadAgendaYear: mocks.load,
}));
import { AgendaReportScreen } from "@/components/screens/agenda-report";

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

const at = (date: string, time: string) =>
  new Date(`${date}T${time}:00-03:00`).toISOString();
let index = 0;
const shift = (overrides: Partial<AgendaShift>): AgendaShift => {
  index += 1;
  return {
    key: `personal:${index}`,
    source: "personal",
    id: String(index),
    href: `/agenda/${index}`,
    paymentHref: `/agenda/${index}`,
    kind: "own",
    startsAt: at("2026-03-10", "19:00"),
    endsAt: at("2026-03-11", "07:00"),
    title: "UTI · Hospital",
    valueCents: 100000,
    dueDate: "2026-04-10",
    counterparty: "Cooperativa",
    cancelled: false,
    settled: false,
    settledCents: null,
    reported: false,
    ...overrides,
  };
};
const today = "2026-06-15";
const shifts = [
  shift({ settled: true, settledCents: 95000 }), // recebido (valor menor)
  shift({ dueDate: "2026-07-10" }), // a receber
  shift({ dueDate: "2026-05-10" }), // vencido
  shift({ kind: "passed", dueDate: "2026-07-01", valueCents: 50000 }), // a pagar
  shift({ kind: "passed", settled: true, valueCents: 40000 }), // pago
  shift({ valueCents: null, dueDate: "2026-04-20" }), // sem valor
  shift({ cancelled: true }), // cancelado
  shift({ dueDate: "2025-12-30" }), // outro ano
  shift({ dueDate: null }), // sem data-limite
  shift({
    source: "mural",
    kind: "took",
    title: "=SOMA(A1) · Plantão",
    dueDate: "2026-04-15",
    counterparty: "",
  }),
];

describe("relatório anual", () => {
  const report = buildAgendaYear(shifts, 2026, today);

  it("soma por situação com a mesma regra do resumo do mês", () => {
    expect(report.totals).toEqual({
      received: 95000,
      // Julho a receber; maio e o repasse do mural de abril já venceram.
      receivable: 100000,
      overdue: 200000,
      payable: 50000,
      paid: 40000,
      withoutValue: 1,
      count: 7,
    });
  });

  it("agrupa pelo mês da data-limite e mantém os doze meses", () => {
    expect(report.months).toHaveLength(12);
    const april = report.months.find((month) => month.month === "2026-04")!;
    expect(april.totals.count).toBe(4);
    expect(april.totals.received).toBe(95000);
    expect(april.totals.paid).toBe(40000);
    expect(april.totals.receivable).toBe(0);
    expect(
      report.months.find((month) => month.month === "2026-05")!.totals.overdue,
    ).toBe(100000);
  });

  it("aceita só anos entre 2020 e o próximo", () => {
    expect(parseReportYear("2025", today)).toBe(2025);
    expect(parseReportYear("2027", today)).toBe(2027);
    expect(parseReportYear("2028", today)).toBe(2026);
    expect(parseReportYear("2019", today)).toBe(2026);
    expect(parseReportYear("abc", today)).toBe(2026);
    expect(parseReportYear(undefined, today)).toBe(2026);
  });

  it("gera planilha brasileira, sem fórmulas e com acentos", () => {
    const csv = buildPaymentsCsv(report);
    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.slice(1).trimEnd().split("\r\n");
    expect(lines).toHaveLength(8);
    expect(lines[0]).toBe(
      '"Mês";"Data-limite";"Data do plantão";"Plantão";"Origem";"Sentido";"Valor previsto (R$)";"Situação";"Valor recebido ou pago (R$)";"Quem paga ou recebe"',
    );
    expect(lines[1]).toBe(
      '"abril";"10/04/2026";"10/03/2026";"UTI · Hospital";"Anotação pessoal";"A receber";"1000,00";"Recebido";"950,00";"Cooperativa"',
    );
    expect(csv).toContain('"\'=SOMA(A1) · Plantão"');
    expect(csv).toContain('"Repasse do mural"');
    expect(csvAmount(123456)).toBe("1234,56");
    expect(csvAmount(null)).toBe("");
  });
});

describe("tela do relatório", () => {
  it("mostra os totais, os meses com valores e a planilha do ano", () => {
    render(
      <AgendaReportScreen
        report={buildAgendaYear(shifts, 2026, today)}
        failed={false}
        currentYear={2026}
      />,
    );
    const link = screen.getByRole("link", {
      name: "Baixar planilha de 2026 (CSV)",
    });
    expect(link).toHaveAttribute("href", "/agenda/relatorio/csv?ano=2026");
    expect(link).toHaveAttribute("download");
    expect(screen.getByText("Abril")).toBeInTheDocument();
    expect(screen.queryByText("Janeiro")).not.toBeInTheDocument();
    expect(
      screen.getByText("1 pagamento sem valor informado não entra nos totais."),
    ).toBeInTheDocument();
    expect(screen.getByText(/não calcula impostos/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Próximo ano" }),
    ).toBeInTheDocument();
  });

  it("não oferece ano fora do intervalo e explica o ano vazio", () => {
    render(
      <AgendaReportScreen
        report={buildAgendaYear([], 2027, today)}
        failed={false}
        currentYear={2026}
      />,
    );
    expect(
      screen.queryByRole("link", { name: "Próximo ano" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ano anterior" })).toHaveAttribute(
      "href",
      "/agenda/relatorio?ano=2026",
    );
    expect(
      screen.getByText("Nenhum pagamento com data-limite em 2027"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Baixar planilha/ }),
    ).not.toBeInTheDocument();
  });
});

describe("GET /agenda/relatorio/csv", () => {
  const get = async (query: string) => {
    const { GET } = await import("@/app/agenda/relatorio/csv/route");
    return GET(
      new Request(`https://www.repassafe.com.br/agenda/relatorio/csv${query}`),
    );
  };

  it("entrega a planilha do ano pedido, privada e sem cache", async () => {
    mocks.load.mockResolvedValue({ shifts, failed: false });
    const response = await get("?ano=2025");
    expect(mocks.load).toHaveBeenCalledWith({ userId: "me" }, 2025);
    expect(response.headers.get("content-type")).toBe(
      "text/csv; charset=utf-8",
    );
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="repassafe-pagamentos-2025.csv"',
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("não entrega planilha incompleta", async () => {
    mocks.load.mockResolvedValue({ shifts: [], failed: true });
    expect((await get("?ano=2026")).status).toBe(503);
  });
});
