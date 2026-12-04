"use client";

import { Building2 } from "lucide-react";
import { useActionState } from "react";
import { ActionFeedback } from "@/components/screens/auth-screen";
import { AppScreen, TopBar } from "@/components/ui/app-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import {
  CheckboxField,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/ui/field";
import { InfoBanner } from "@/components/ui/info-banner";
import {
  GROUP_REQUEST_NOTES_MAX,
  type GroupRequestState,
} from "@/features/groups/requests";
import { brazilianStates } from "@/features/registration/schemas";
import { PATIENT_DATA_NOTICE } from "@/features/shifts/copy";
import styles from "./screens.module.css";
import css from "./group-request.module.css";

type RequestAction = (
  state: GroupRequestState,
  formData: FormData,
) => Promise<GroupRequestState>;

const steps = [
  "Você envia o pedido com a instituição, o setor e a sua função.",
  "A equipe do Repassafe confirma sua função com a instituição, pelo contato informado ou por um canal oficial.",
  "O grupo é criado e você passa a ser aprovador dele. Avisamos no app e por e-mail.",
  "Você envia ao suporte o nome e o CRM dos médicos da escala, e a equipe registra os vínculos.",
];

/** Pedido de grupo institucional (derivada de S05: formulário em etapas curtas). */
export function GroupRequestScreen({
  eligible,
  action,
}: {
  eligible: boolean;
  action: RequestAction;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const values = state.values ?? {};
  const errors = state.fieldErrors ?? {};
  return (
    <AppScreen
      header={<TopBar title="Pedir grupo institucional" backHref="/grupos" />}
    >
      <p className={styles.intro}>
        Para quem coordena uma escala. O grupo institucional reúne os médicos da
        escala, e os repasses podem passar pela sua aprovação antes do registro
        do acordo.
      </p>
      <section className={css.steps} aria-labelledby="request-steps">
        <h2 id="request-steps" className={css.stepsTitle}>
          Como funciona
        </h2>
        <ol className={css.stepList}>
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>

      {eligible ? (
        <form
          key={state.attempt ?? 0}
          action={submit}
          className={styles.form}
          noValidate
        >
          <TextField
            name="institutionName"
            label="Instituição"
            autoComplete="organization"
            maxLength={120}
            required
            defaultValue={values.institutionName}
            hint="Nome do hospital, clínica ou serviço. Ex.: Hospital Exemplo."
            error={errors.institutionName}
          />
          <div className={styles.formGrid2}>
            <TextField
              name="city"
              label="Cidade"
              autoComplete="address-level2"
              maxLength={80}
              required
              defaultValue={values.city}
              error={errors.city}
            />
            <SelectField
              name="uf"
              label="UF"
              required
              defaultValue={values.uf ?? ""}
              error={errors.uf}
            >
              <option value="">Selecionar</option>
              {brazilianStates.map((uf) => (
                <option key={uf}>{uf}</option>
              ))}
            </SelectField>
          </div>
          <TextField
            name="groupName"
            label="Setor ou escala"
            maxLength={80}
            required
            autoComplete="off"
            defaultValue={values.groupName}
            hint="Nome que o grupo terá no app. Ex.: Emergência adulto."
            error={errors.groupName}
          />
          <TextField
            name="requesterFunction"
            label="Sua função na instituição"
            maxLength={120}
            required
            autoComplete="organization-title"
            defaultValue={values.requesterFunction}
            hint="Ex.: Coordenação médica da emergência."
            error={errors.requesterFunction}
          />
          <TextField
            name="institutionalContact"
            label="Contato da instituição para confirmação"
            maxLength={160}
            required
            autoComplete="off"
            defaultValue={values.institutionalContact}
            hint="Telefone ou e-mail da diretoria, do RH ou da coordenação. Não use um contato pessoal."
            error={errors.institutionalContact}
          />
          <SelectField
            name="requiresApproval"
            label="Os repasses deste grupo precisam da sua aprovação?"
            defaultValue={values.requiresApproval ?? "yes"}
            hint="A equipe pode ajustar essa regra com você antes de criar o grupo."
            error={errors.requiresApproval}
          >
            <option value="yes">
              Sim, aprovo cada repasse antes do registro
            </option>
            <option value="no">
              Não, o acordo é registrado quando o substituto confirma
            </option>
          </SelectField>
          <TextAreaField
            name="notes"
            label="Observações (opcional)"
            maxLength={GROUP_REQUEST_NOTES_MAX}
            defaultValue={values.notes}
            hint={`Ex.: quantos médicos participam da escala. ${PATIENT_DATA_NOTICE}`}
            error={errors.notes}
          />
          <CheckboxField
            name="confirm"
            label="Declaro que coordeno esta escala ou tenho autorização da instituição para pedir o grupo, e que a equipe pode confirmar essa informação com a instituição."
            defaultChecked={values.confirm === "on"}
            error={errors.confirm}
          />
          <ActionFeedback
            state={{
              status: state.status ?? "idle",
              message: state.message ?? "",
            }}
          />
          <Button
            type="submit"
            block
            loading={pending}
            icon={<Building2 size={20} aria-hidden="true" />}
          >
            Enviar pedido
          </Button>
        </form>
      ) : (
        <>
          <InfoBanner variant="warning">
            Seu cadastro precisa estar aprovado e vigente para pedir um grupo
            institucional.
          </InfoBanner>
          <ButtonLink href="/cadastro/completar" variant="secondary" block>
            Ver meu cadastro
          </ButtonLink>
        </>
      )}
    </AppScreen>
  );
}
