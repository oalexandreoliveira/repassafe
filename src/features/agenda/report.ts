import { dayKey } from "@/features/shifts/format";
import {
  monthName,
  monthOf,
  paymentDirection,
  paymentPresentation,
  paymentState,
  type AgendaPayment,
  type AgendaShift,
} from "./model";

/**
 * Relatório anual de pagamentos da agenda, pelo mês da data-limite, com a mesma
 * regra do resumo do mês. Plantões sem data-limite ficam fora, como na agenda. O
 * relatório organiza o que está na agenda; não calcula impostos.
 */
export type ReportTotals = {
  received: number;
  receivable: number;
  overdue: number;
  payable: number;
  paid: number;
  /** Pagamentos sem valor informado (não entram nos totais). */
  withoutValue: number;
  count: number;
};

export type AgendaYearReport = {
  year: number;
  totals: ReportTotals;
  months: { month: string; totals: ReportTotals }[];
  payments: AgendaPayment[];
};

/** Ano pedido (?ano=2026) entre 2020 e o próximo ano; senão, o ano corrente. */
export function parseReportYear(
  value: string | string[] | undefined,
  today: string,
) {
  const current = Number(today.slice(0, 4));
  const year = typeof value === "string" ? Number(value) : NaN;
  return Number.isInteger(year) && year >= 2020 && year <= current + 1
    ? year
    : current;
}

const empty = (): ReportTotals => ({
  received: 0,
  receivable: 0,
  overdue: 0,
  payable: 0,
  paid: 0,
  withoutValue: 0,
  count: 0,
});

function add(totals: ReportTotals, payment: AgendaPayment) {
  totals.count += 1;
  const settled = payment.state === "settled";
  const amount = settled
    ? (payment.shift.settledCents ?? payment.amountCents)
    : payment.amountCents;
  if (amount === null) {
    totals.withoutValue += 1;
    return;
  }
  if (payment.direction === "pay") {
    if (settled) totals.paid += amount;
    else totals.payable += amount;
  } else if (settled) totals.received += amount;
  else if (payment.state === "overdue") totals.overdue += amount;
  else totals.receivable += amount;
}

export function buildAgendaYear(
  shifts: AgendaShift[],
  year: number,
  today: string,
): AgendaYearReport {
  const prefix = `${year}-`;
  const payments: AgendaPayment[] = shifts
    // Mesmo critério do resumo do mês: o pagamento de um registro mostrado dentro
    // de uma anotação continua à parte.
    .filter((shift) => !shift.cancelled && shift.dueDate?.startsWith(prefix))
    .map((shift) => ({
      key: `${shift.key}:payment`,
      shift,
      direction: paymentDirection(shift.kind),
      state: paymentState(shift, today),
      dueDate: shift.dueDate!,
      amountCents: shift.valueCents,
    }))
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) ||
        a.shift.startsAt.localeCompare(b.shift.startsAt),
    );

  const totals = empty();
  const byMonth = new Map<string, ReportTotals>();
  for (let index = 1; index <= 12; index += 1)
    byMonth.set(`${year}-${String(index).padStart(2, "0")}`, empty());
  for (const payment of payments) {
    add(totals, payment);
    add(byMonth.get(monthOf(payment.dueDate))!, payment);
  }
  return {
    year,
    totals,
    months: [...byMonth].map(([month, value]) => ({ month, totals: value })),
    payments,
  };
}

const sourceLabels: Record<AgendaShift["source"], string> = {
  personal: "Anotação pessoal",
  mural: "Repasse do mural",
  registered: "Acordo registrado",
};

/** "1234,56" (sem separador de milhar), para planilhas em português. */
export function csvAmount(cents: number | null) {
  return cents === null ? "" : (cents / 100).toFixed(2).replace(".", ",");
}

/** Célula entre aspas, sem quebra de linha e sem virar fórmula na planilha. */
export function csvCell(value: string) {
  const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""').replace(/[\r\n]+/g, " ")}"`;
}

const brDate = (date: string) => date.split("-").reverse().join("/");

/** Planilha do ano: uma linha por pagamento, separada por ponto e vírgula. */
export function buildPaymentsCsv(report: AgendaYearReport) {
  const header = [
    "Mês",
    "Data-limite",
    "Data do plantão",
    "Plantão",
    "Origem",
    "Sentido",
    "Valor previsto (R$)",
    "Situação",
    "Valor recebido ou pago (R$)",
    "Quem paga ou recebe",
  ];
  const rows = report.payments.map((payment) => {
    const settled = payment.state === "settled";
    return [
      monthName(monthOf(payment.dueDate)),
      brDate(payment.dueDate),
      brDate(dayKey(payment.shift.startsAt)),
      payment.shift.title,
      sourceLabels[payment.shift.source],
      payment.direction === "receive" ? "A receber" : "A pagar",
      csvAmount(payment.amountCents),
      paymentPresentation(payment).label,
      settled
        ? csvAmount(payment.shift.settledCents ?? payment.amountCents)
        : "",
      payment.shift.counterparty,
    ];
  });
  // BOM: o Excel reconhece UTF-8 e mantém os acentos.
  return (
    "﻿" +
    [header, ...rows].map((line) => line.map(csvCell).join(";")).join("\r\n") +
    "\r\n"
  );
}
