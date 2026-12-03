import "server-only";
import { loadAgendaShifts, type AgendaIdentity } from "@/lib/agenda";
import { shiftsOverlapping } from "@/features/agenda/model";

export type ScheduleConflict = {
  key: string;
  title: string;
  startsAt: string;
  endsAt: string;
  href: string;
};

/** Mês (AAAA-MM) do instante em Fortaleza (UTC−3, sem horário de verão). */
const fortalezaMonth = (instant: number) =>
  new Date(instant - 3 * 3_600_000).toISOString().slice(0, 7);

/**
 * Plantões da agenda do usuário que se sobrepõem ao horário de uma oferta. É só um
 * aviso: não impede candidatar-se nem aceitar, e uma falha de leitura não mostra
 * nada. Lê também o mês anterior ao início, para plantões noturnos que atravessam
 * a virada do mês.
 */
export async function findScheduleConflicts(
  identity: Pick<AgendaIdentity, "supabase" | "userId" | "profile">,
  range: { startsAt: string; endsAt: string },
): Promise<ScheduleConflict[]> {
  const start = Date.parse(range.startsAt);
  const end = Date.parse(range.endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    return [];
  const months = [
    ...new Set([
      fortalezaMonth(start - 86_400_000),
      fortalezaMonth(start),
      fortalezaMonth(end),
    ]),
  ];
  try {
    const agenda = { ...identity, canPublish: false } as AgendaIdentity;
    const results = await Promise.all(
      months.map((month) => loadAgendaShifts(agenda, month)),
    );
    const byKey = new Map(
      results
        .flatMap((result) => result.shifts)
        .map((shift) => [shift.key, shift]),
    );
    return shiftsOverlapping([...byKey.values()], range).map((shift) => ({
      key: shift.key,
      title: shift.title,
      startsAt: shift.startsAt,
      endsAt: shift.endsAt,
      href: shift.href,
    }));
  } catch {
    return [];
  }
}
