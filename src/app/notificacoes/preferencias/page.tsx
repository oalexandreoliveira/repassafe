import type { Metadata } from "next";
import { OfferAlertsScreen } from "@/components/screens/offer-alerts";
import {
  defaultOfferAlerts,
  type OfferAlerts,
} from "@/features/notifications/offer-alerts";
import { requireAgendaUser } from "@/lib/agenda";
import { saveOfferAlertsAction } from "./actions";

export const metadata: Metadata = {
  title: "Avisos de plantões",
  robots: { index: false, follow: false },
};

type Row = {
  enabled: boolean;
  sectors: string[];
  periods: ("day" | "night")[];
  weekdays: number[];
  min_value_cents: number | null;
  emergency_only: boolean;
};

/** Preferências de aviso de plantões novos (só médicos). */
export default async function OfferAlertsPage() {
  const identity = await requireAgendaUser();
  const { data } = await identity.supabase.rpc("offer_alerts_read");
  const row = (data as Row[] | null)?.[0];
  const alerts: OfferAlerts = row
    ? {
        enabled: row.enabled,
        sectors: row.sectors,
        periods: row.periods,
        weekdays: row.weekdays,
        minValueCents: row.min_value_cents,
        emergencyOnly: row.emergency_only,
      }
    : defaultOfferAlerts;
  return <OfferAlertsScreen alerts={alerts} action={saveOfferAlertsAction} />;
}
