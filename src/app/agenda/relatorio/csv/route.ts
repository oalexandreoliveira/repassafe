import {
  buildAgendaYear,
  buildPaymentsCsv,
  parseReportYear,
} from "@/features/agenda/report";
import { businessDate } from "@/features/agreements/schema";
import { loadAgendaYear, requireAgendaUser } from "@/lib/agenda";

/** Planilha anual de pagamentos da agenda, só para a própria pessoa. */
export async function GET(request: Request) {
  const identity = await requireAgendaUser();
  const today = businessDate();
  const year = parseReportYear(
    new URL(request.url).searchParams.get("ano") ?? undefined,
    today,
  );
  const { shifts, failed } = await loadAgendaYear(identity, year);
  // Planilha incompleta passaria por completa: melhor falhar e tentar de novo.
  if (failed)
    return new Response(
      "Não foi possível carregar toda a agenda. Tente novamente.",
      {
        status: 503,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  return new Response(buildPaymentsCsv(buildAgendaYear(shifts, year, today)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="repassafe-pagamentos-${year}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
