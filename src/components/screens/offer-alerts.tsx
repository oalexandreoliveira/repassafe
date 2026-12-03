"use client";

import { useActionState } from "react";
import { AppScreen, TopBar } from "@/components/ui/app-shell";
import { CheckboxField, TextField } from "@/components/ui/field";
import { InfoBanner } from "@/components/ui/info-banner";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  formatAlertValue,
  periodOptions,
  weekdayOptions,
  type OfferAlerts,
  type OfferAlertsState,
} from "@/features/notifications/offer-alerts";
import styles from "./offer-alerts.module.css";

/** Preferências de aviso de plantões novos. */
export function OfferAlertsScreen({
  alerts,
  action,
}: {
  alerts: OfferAlerts;
  action: (
    state: OfferAlertsState,
    formData: FormData,
  ) => Promise<OfferAlertsState>;
}) {
  const [state, submit] = useActionState(action, {});
  return (
    <AppScreen
      header={<TopBar title="Avisos de plantões" backHref="/notificacoes" />}
    >
      <p className={styles.intro}>
        Escolha de quais plantões novos você quer ser avisado. Sem nenhuma
        escolha, você recebe todos os avisos. O mural continua mostrando todas
        as ofertas.
      </p>
      <form action={submit} className={styles.form} noValidate>
        <CheckboxField
          name="enabled"
          label="Receber avisos de plantões novos"
          defaultChecked={alerts.enabled}
        />

        <TextField
          name="sectors"
          label="Setores"
          defaultValue={alerts.sectors.join(", ")}
          hint="Opcional. Separe por vírgula, como: UTI, Pronto-socorro. Vale o plantão cujo setor contém uma das palavras."
          error={state.fieldErrors?.sectors}
          maxLength={700}
        />

        <fieldset className={styles.group}>
          <legend className={styles.legend}>Turno</legend>
          <p className={styles.help}>Sem marcar, vale qualquer turno.</p>
          {periodOptions.map(([value, label, help]) => (
            <CheckboxField
              key={value}
              id={`period-${value}`}
              name="periods"
              value={value}
              label={`${label} · ${help}`}
              defaultChecked={alerts.periods.includes(value)}
            />
          ))}
        </fieldset>

        <fieldset className={styles.group}>
          <legend className={styles.legend}>Dias da semana</legend>
          <p className={styles.help}>
            Pelo dia de início do plantão. Sem marcar, vale qualquer dia.
          </p>
          <div className={styles.days}>
            {weekdayOptions.map(([value, label]) => (
              <CheckboxField
                key={value}
                id={`weekday-${value}`}
                name="weekdays"
                value={String(value)}
                label={label}
                defaultChecked={alerts.weekdays.includes(value)}
              />
            ))}
          </div>
        </fieldset>

        <TextField
          name="minValue"
          label="Valor mínimo (R$)"
          inputMode="decimal"
          defaultValue={formatAlertValue(alerts.minValueCents)}
          hint="Opcional. Plantões abaixo desse valor não geram aviso."
          error={state.fieldErrors?.minValue}
        />

        <CheckboxField
          name="emergencyOnly"
          label="Só plantões emergenciais"
          defaultChecked={alerts.emergencyOnly}
        />

        {state.error ? (
          <InfoBanner variant="warning" role="alert">
            {state.error}
          </InfoBanner>
        ) : null}
        {state.message ? (
          <InfoBanner role="status">{state.message}</InfoBanner>
        ) : null}
        <SubmitButton block pendingLabel="Salvando…">
          Salvar preferências
        </SubmitButton>
      </form>
      <p className={styles.help}>
        As preferências valem para os avisos de plantões novos do mural e dos
        seus grupos. Avisos sobre candidaturas, seleção e repasses de que você
        participa continuam chegando.
      </p>
    </AppScreen>
  );
}
