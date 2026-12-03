import Link from "next/link";
import { InfoBanner } from "@/components/ui/info-banner";
import { formatHourRange, formatShiftDay } from "@/features/shifts/format";
import type { ScheduleConflict } from "@/lib/shifts/conflicts";
import styles from "./schedule-conflict-notice.module.css";

/**
 * Aviso de horário sobreposto à agenda do usuário. Não impede a ação: quem vai
 * repassar o outro plantão pode seguir.
 */
export function ScheduleConflictNotice({
  conflicts,
  action,
}: {
  conflicts: ScheduleConflict[];
  /** "se candidatar" ou "aceitar". */
  action: string;
}) {
  if (!conflicts.length) return null;
  return (
    <InfoBanner variant="warning">
      <p className={styles.title}>
        {conflicts.length === 1
          ? "Horário sobreposto a outro plantão seu"
          : "Horário sobreposto a outros plantões seus"}
      </p>
      <ul className={styles.list}>
        {conflicts.map((conflict) => (
          <li key={conflict.key}>
            <Link href={conflict.href}>{conflict.title}</Link>
            <span>
              {formatShiftDay(conflict.startsAt)} ·{" "}
              {formatHourRange(conflict.startsAt, conflict.endsAt)}
            </span>
          </li>
        ))}
      </ul>
      <p>Confira sua agenda antes de {action}.</p>
    </InfoBanner>
  );
}
