import { z } from "zod";

/** Preferências de aviso de plantões novos (private.offer_alert_preferences). */
export type OfferAlerts = {
  enabled: boolean;
  sectors: string[];
  periods: ("day" | "night")[];
  weekdays: number[];
  minValueCents: number | null;
  emergencyOnly: boolean;
};

export const defaultOfferAlerts: OfferAlerts = {
  enabled: true,
  sectors: [],
  periods: [],
  weekdays: [],
  minValueCents: null,
  emergencyOnly: false,
};

export const periodOptions = [
  ["day", "Dia", "Início entre 6h e 17h59"],
  ["night", "Noite", "Início entre 18h e 5h59"],
] as const;

export const weekdayOptions = [
  [1, "Segunda"],
  [2, "Terça"],
  [3, "Quarta"],
  [4, "Quinta"],
  [5, "Sexta"],
  [6, "Sábado"],
  [0, "Domingo"],
] as const;

export type OfferAlertsState = {
  message?: string;
  error?: string;
  fieldErrors?: Partial<Record<"sectors" | "minValue", string>>;
};

const amount = /^\d{1,7}(?:[.,]\d{1,2})?$/;

/** Lê o formulário: setores separados por vírgula e valor em reais ("1.500,00" ou "1500"). */
export function parseOfferAlerts(
  form: FormData,
): { data: OfferAlerts } | { fieldErrors: OfferAlertsState["fieldErrors"] } {
  const sectors = String(form.get("sectors") ?? "")
    .split(",")
    .map((word) => word.trim())
    .filter(Boolean);
  const fieldErrors: OfferAlertsState["fieldErrors"] = {};
  if (sectors.length > 10 || sectors.some((word) => word.length > 60))
    fieldErrors.sectors = "Use até 10 setores, separados por vírgula.";
  const rawValue = String(form.get("minValue") ?? "")
    .trim()
    .replace(/\.(?=\d{3}(?:\D|$))/g, "");
  let minValueCents: number | null = null;
  if (rawValue) {
    if (!amount.test(rawValue))
      fieldErrors.minValue = "Informe o valor em reais, como 1500 ou 1500,00.";
    else minValueCents = Math.round(Number(rawValue.replace(",", ".")) * 100);
    if (minValueCents === 0)
      fieldErrors.minValue =
        "Informe um valor maior que zero ou deixe em branco.";
  }
  if (Object.keys(fieldErrors).length) return { fieldErrors };
  const periods = z
    .array(z.enum(["day", "night"]))
    .parse(form.getAll("periods").map(String));
  const weekdays = z
    .array(z.coerce.number().int().min(0).max(6))
    .parse(form.getAll("weekdays").map(String));
  return {
    data: {
      enabled: form.get("enabled") === "on",
      sectors,
      periods: [...new Set(periods)],
      weekdays: [...new Set(weekdays)].sort(),
      minValueCents,
      emergencyOnly: form.get("emergencyOnly") === "on",
    },
  };
}

/** "1500,00" para mostrar no campo. */
export function formatAlertValue(cents: number | null) {
  return cents === null ? "" : (cents / 100).toFixed(2).replace(".", ",");
}
