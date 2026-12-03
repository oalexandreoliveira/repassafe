import type { Metadata } from "next";
import { AgendaReportScreen } from "@/components/screens/agenda-report";
import { buildAgendaYear, parseReportYear } from "@/features/agenda/report";
import { businessDate } from "@/features/agreements/schema";
import { loadAgendaYear, requireAgendaUser } from "@/lib/agenda";

export const metadata: Metadata = {
  title: "Relatório de pagamentos",
  robots: { index: false, follow: false },
};

/** Relatório anual de pagamentos da agenda. */
export default async function AgendaReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const identity = await requireAgendaUser();
  const today = businessDate();
  const year = parseReportYear((await searchParams).ano, today);
  const { shifts, failed } = await loadAgendaYear(identity, year);
  return (
    <AgendaReportScreen
      report={buildAgendaYear(shifts, year, today)}
      failed={failed}
      currentYear={Number(today.slice(0, 4))}
    />
  );
}
