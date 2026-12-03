"use server";

import { revalidatePath } from "next/cache";
import {
  parseOfferAlerts,
  type OfferAlertsState,
} from "@/features/notifications/offer-alerts";
import { requireAgendaUser } from "@/lib/agenda";

/** Salva as preferências de aviso de plantões novos da própria pessoa. */
export async function saveOfferAlertsAction(
  _previous: OfferAlertsState,
  formData: FormData,
): Promise<OfferAlertsState> {
  const identity = await requireAgendaUser();
  const parsed = parseOfferAlerts(formData);
  if (!("data" in parsed))
    return {
      error: "Revise os campos indicados.",
      fieldErrors: parsed.fieldErrors,
    };
  const alerts = parsed.data;
  const { error } = await identity.supabase.rpc("offer_alerts_save", {
    alerts_enabled: alerts.enabled,
    alert_sectors: alerts.sectors,
    alert_periods: alerts.periods,
    alert_weekdays: alerts.weekdays,
    alert_min_value_cents: alerts.minValueCents,
    alert_emergency_only: alerts.emergencyOnly,
  });
  if (error)
    return {
      error: "Não foi possível salvar as preferências. Tente novamente.",
    };
  revalidatePath("/notificacoes/preferencias");
  return { message: "Preferências salvas." };
}
