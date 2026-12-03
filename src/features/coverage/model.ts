import { dayKey, formatTime } from "@/features/shifts/format";

/** Painel de cobertura dos grupos em que a pessoa é aprovadora. */
export type CoverageSource = "mural" | "registered";

export type CoverageItem = {
  key: string;
  source: CoverageSource;
  /** "UTI · Grupo" */
  title: string;
  groupName: string;
  startsAt: string;
  endsAt: string;
  href: string;
  /** Situação da oferta sem substituto (para os abertos). */
  offerStatus?: string;
};

export type Coverage = {
  groups: { id: string; name: string }[];
  /** Repasses aguardando decisão da coordenação, do mais próximo ao mais distante. */
  pending: CoverageItem[];
  /** Plantões dos próximos 14 dias ainda sem substituto. */
  open: CoverageItem[];
  /** Repasses confirmados com início nos próximos 14 dias. */
  confirmed: number;
  failed: boolean;
};

export const COVERAGE_DAYS = 14;

const byStart = (a: CoverageItem, b: CoverageItem) =>
  Date.parse(a.startsAt) - Date.parse(b.startsAt);

export function sortCoverage(items: CoverageItem[]) {
  return [...items].sort(byStart);
}

/** "Começa hoje às 19:00", "Começa amanhã às 07:00", "Começa em 3 dias". */
export function startsInLabel(startsAt: string, now: Date) {
  if (Date.parse(startsAt) <= now.valueOf()) return "Já começou";
  const day = (value: string | Date) =>
    Date.parse(`${dayKey(value)}T00:00:00Z`) / 86_400_000;
  const days = day(startsAt) - day(now);
  if (days === 0) return `Começa hoje às ${formatTime(startsAt)}`;
  if (days === 1) return `Começa amanhã às ${formatTime(startsAt)}`;
  return `Começa em ${days} dias`;
}

/** Decisão urgente: o plantão começa em menos de 24 horas. */
export function isUrgent(startsAt: string, now: Date) {
  return Date.parse(startsAt) - now.valueOf() < 86_400_000;
}
