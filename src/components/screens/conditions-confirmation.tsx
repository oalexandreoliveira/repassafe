import { AppScreen, TopBar } from "@/components/ui/app-shell";
import { CheckboxField } from "@/components/ui/field";
import { InfoBanner } from "@/components/ui/info-banner";
import {
  KeyValueList,
  type KeyValueItem,
} from "@/components/ui/key-value-list";
import { ProgressSteps } from "@/components/ui/progress";
import { SelectionSubmit } from "@/components/ui/selection-submit";
import { SubmitButton } from "@/components/ui/submit-button";
import { AGREEMENT_CONSENT, PAYMENT_NOTICE } from "@/features/shifts/copy";
import { formatPeriod } from "@/features/shifts/format";
import { offerTitle, type OfferSummary } from "@/features/shifts/offer-view";
import { formatCurrency } from "@/features/shifts/schemas";
import { CommandFields, type FormAction } from "./command-fields";
import styles from "./screens.module.css";
import type { CandidateProfile } from "@/features/shifts/candidate-profile";
import { CandidateProfessionalDetails } from "./candidate-professional-details";
import type { DisplayedTerms } from "@/features/shifts/accepted-terms";
import { TermsHashField, TermsVersion } from "./terms-version";
import { ScheduleConflictNotice } from "@/components/schedule-conflict-notice";
import type { ScheduleConflict } from "@/lib/shifts/conflicts";

const ACCEPT_FORM_ID = "aceitar-condicoes";

/** Legenda do progresso no momento da confirmação das condições (etapa 3). */
export function confirmationProgress(requiresApproval: boolean) {
  return requiresApproval
    ? {
        total: 5,
        caption: "Etapa 3 de 5 · depois: aprovação da coordenação e registro",
      }
    : { total: 4, caption: "Etapa 3 de 4 · depois: confirmação do repasse" };
}

/** Condições exibidas em S09 (as mesmas que vão para o registro do acordo). */
export function conditionItems(
  offer: OfferSummary,
  parties: { owner: string; substitute: string },
): KeyValueItem[] {
  return [
    { label: "Plantão", value: offerTitle(offer) },
    { label: "Período", value: formatPeriod(offer.startsAt, offer.endsAt) },
    { label: "Repassa", value: parties.owner },
    { label: "Assume", value: parties.substitute },
    ...(offer.valueCents !== undefined
      ? [
          { label: "Valor", value: formatCurrency(offer.valueCents) },
          {
            label: "Condições de pagamento",
            value: offer.paymentTerms ?? "",
            stacked: true,
          },
        ]
      : []),
    ...(offer.notes
      ? [
          {
            label: "Observações operacionais",
            value: offer.notes,
            stacked: true,
          },
        ]
      : []),
  ];
}

function Conditions({
  offer,
  parties,
}: {
  offer: OfferSummary;
  parties: { owner: string; substitute: string };
}) {
  const progress = confirmationProgress(offer.requiresApproval);
  return (
    <>
      <ProgressSteps
        total={progress.total}
        current={3}
        caption={progress.caption}
      />
      <KeyValueList items={conditionItems(offer, parties)} />
      <InfoBanner>{PAYMENT_NOTICE}</InfoBanner>
    </>
  );
}

/** S09 · Titular revisa as condições e envia a escolha ao substituto. */
export function OwnerConditionsReview({
  offer,
  applicationId,
  candidateName,
  candidateProfile,
  now,
  select,
}: {
  offer: OfferSummary;
  applicationId: string;
  candidateName: string;
  candidateProfile?: CandidateProfile;
  now?: Date;
  select: FormAction;
}) {
  return (
    <AppScreen
      header={
        <TopBar
          title="Confirmar condições"
          backHref={`/plantoes/${offer.id}/candidaturas`}
        />
      }
      footer={
        <form action={select}>
          <CommandFields targetId={applicationId} />
          <SubmitButton block>Selecionar e enviar ao substituto</SubmitButton>
        </form>
      }
    >
      {candidateProfile && now && (
        <CandidateProfessionalDetails
          name={candidateName}
          profile={candidateProfile}
          now={now}
        />
      )}
      <Conditions
        offer={offer}
        parties={{ owner: "Você", substitute: candidateName }}
      />
      <p className={styles.help}>
        Quem assume recebe um aviso para confirmar estas mesmas condições.
      </p>
    </AppScreen>
  );
}

/**
 * S09 · Substituto aceita (ou recusa) as condições com a concordância obrigatória.
 * Com termos congelados na seleção, a tela mostra exatamente esse conteúdo e envia
 * o hash dele nos dois formulários.
 */
export function SubstituteConditions({
  offer,
  terms,
  substitutionId,
  confirm,
  scheduleConflicts = [],
}: {
  offer: OfferSummary;
  /** Ausente nas seleções anteriores a 02/12/2026, que seguem sem hash. */
  terms?: DisplayedTerms | null;
  substitutionId: string;
  confirm: FormAction;
  /** Plantões da agenda do substituto no mesmo horário; só aviso. */
  scheduleConflicts?: ScheduleConflict[];
}) {
  return (
    <AppScreen
      header={
        <TopBar
          title="Confirmar condições"
          backHref={`/plantoes/${offer.id}`}
        />
      }
      footer={
        <>
          <SelectionSubmit
            form={ACCEPT_FORM_ID}
            requires="input[name=termsAcknowledged]:checked"
          >
            Aceitar condições
          </SelectionSubmit>
          <form action={confirm}>
            <CommandFields targetId={substitutionId} />
            <input type="hidden" name="accepted" value="false" />
            <TermsHashField sha256={terms?.sha256} />
            <SubmitButton variant="ghost" block>
              Recusar
            </SubmitButton>
          </form>
        </>
      }
    >
      <Conditions
        offer={terms?.offer ?? offer}
        parties={{ owner: "Quem publicou o plantão", substitute: "Você" }}
      />
      {terms ? (
        <TermsVersion
          sha256={terms.sha256}
          note="Seu aceite fica registrado com esta versão das condições."
        />
      ) : null}
      <ScheduleConflictNotice conflicts={scheduleConflicts} action="aceitar" />
      <form id={ACCEPT_FORM_ID} action={confirm}>
        <CommandFields targetId={substitutionId} />
        <input type="hidden" name="accepted" value="true" />
        <TermsHashField sha256={terms?.sha256} />
        <CheckboxField
          name="termsAcknowledged"
          value="true"
          required
          label={AGREEMENT_CONSENT}
        />
      </form>
    </AppScreen>
  );
}
