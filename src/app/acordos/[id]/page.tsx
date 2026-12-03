import { createHash } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { AgreementRegistered } from "@/components/screens/agreement-registered";
import { AppScreen, TopBar } from "@/components/ui/app-shell";
import { buttonClassName } from "@/components/ui/button";
import { InfoBanner } from "@/components/ui/info-banner";
import {
  getAdministrativeAccess,
  getVerifiedIdentity,
  requireAdminIdentity,
} from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseAcceptedTerms } from "@/features/shifts/accepted-terms";

type AgreementContent = {
  document_type: string;
  schema_version: string;
  agreement_id: string;
  substitution_id: string;
  offer_id: string;
  parties: {
    owner: { profile_id: string; display_name: string };
    substitute: { profile_id: string; display_name: string };
  };
  group: { id: string; name: string; institution_name: string } | null;
  agreement_confirmed_at: string;
  owner_offer_terms: {
    actor_id: string;
    acknowledged_at: string;
  } | null;
  terms: {
    starts_at: string;
    ends_at: string;
    sector: string;
    value_cents: number;
    payment_terms: string;
    confirmed_at: string;
    approved_by?: string;
    /** Versão 2.0. */
    notes?: string | null;
    terms_sha256?: string;
  };
  /** Versão 2.0: condições congeladas na seleção, exibidas no aceite. */
  accepted_terms?: { sha256: string; canonical_text: string };
};

type EvidenceEvent = {
  id: string;
  agreement_id: string;
  event_type: string;
  actor_id: string | null;
  occurred_at: string;
  recorded_at: string;
  document_sha256: string;
  previous_event_sha256: string | null;
  event_sha256: string;
  event_content: string;
};

function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Versão 2.0: o texto aceito reproduz o hash citado no documento e no acordo.
 * Versão 1.0: não há condições congeladas a conferir.
 */
function verifyAcceptedTerms(content: AgreementContent, schemaVersion: string) {
  if (content.schema_version !== schemaVersion) return false;
  const accepted = content.accepted_terms;
  if (schemaVersion !== "2.0") return accepted === undefined;
  if (!accepted || typeof accepted.canonical_text !== "string") return false;
  return (
    sha256(accepted.canonical_text) === accepted.sha256 &&
    content.terms.terms_sha256 === accepted.sha256 &&
    parseAcceptedTerms(accepted.canonical_text)?.substitution_id ===
      content.substitution_id
  );
}

function verifyEventChain(
  events: EvidenceEvent[],
  documentHash: string,
  acceptedTermsHash?: string,
) {
  if (events.length === 0) return false;
  let previousHash: string | null = null;
  for (const event of events) {
    let content: Record<string, unknown>;
    try {
      content = JSON.parse(event.event_content) as Record<string, unknown>;
    } catch {
      return false;
    }
    if (!content || typeof content !== "object" || Array.isArray(content)) {
      return false;
    }
    if (
      sha256(event.event_content) !== event.event_sha256 ||
      event.previous_event_sha256 !== previousHash ||
      content.id !== event.id ||
      content.agreement_id !== event.agreement_id ||
      content.event_type !== event.event_type ||
      content.actor_id !== event.actor_id ||
      content.recorded_at !== event.recorded_at ||
      // Compara o instante, não o texto: o banco e a API podem formatar o
      // mesmo horário de jeitos diferentes.
      typeof content.occurred_at !== "string" ||
      Date.parse(content.occurred_at) !== Date.parse(event.occurred_at) ||
      content.document_sha256 !== event.document_sha256 ||
      event.document_sha256 !== documentHash ||
      content.previous_event_sha256 !== event.previous_event_sha256
    ) {
      return false;
    }
    // Versão 2.0: aceite e aprovação apontam a mesma versão das condições.
    if (
      acceptedTermsHash &&
      ["substitute_accepted", "institution_approved"].includes(
        event.event_type,
      ) &&
      (content.metadata as { terms_sha256?: unknown } | undefined)
        ?.terms_sha256 !== acceptedTermsHash
    ) {
      return false;
    }
    previousHash = event.event_sha256;
  }
  return true;
}

export default async function AgreementDocumentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const identity = await getVerifiedIdentity();
  if (!identity)
    redirect(`/entrar?proximo=${encodeURIComponent(`/acordos/${id}`)}`);

  let dataClient = identity.supabase;
  const isAdministrator = Boolean(await getAdministrativeAccess(identity));
  if (isAdministrator) {
    await requireAdminIdentity();
    dataClient = createAdminClient();
  }

  const [
    { data: document, error: documentError },
    { data: events, error: eventsError },
  ] = await Promise.all([
    dataClient
      .from("agreement_documents")
      .select(
        "agreement_id,schema_version,canonical_content,canonical_content_text,document_sha256,generated_at",
      )
      .eq("agreement_id", id)
      .maybeSingle(),
    dataClient
      .from("agreement_evidence_events")
      .select(
        "id,agreement_id,event_type,actor_id,occurred_at,recorded_at,document_sha256,previous_event_sha256,event_sha256,event_content",
      )
      .eq("agreement_id", id)
      .order("recorded_at")
      .order("id"),
  ]);
  if (documentError) {
    return (
      <AppScreen
        header={
          <TopBar
            title="Comprovante do repasse"
            backHref={isAdministrator ? "/admin" : "/plantoes"}
          />
        }
        footer={
          <a
            href={`/acordos/${encodeURIComponent(id)}`}
            className={buttonClassName({ block: true })}
          >
            Tentar novamente
          </a>
        }
      >
        <InfoBanner variant="warning" role="alert">
          Não foi possível ler o documento. A verificação está indisponível no
          momento. Tente novamente.
        </InfoBanner>
      </AppScreen>
    );
  }
  if (!document) notFound();

  const content = document.canonical_content as unknown as AgreementContent;
  const evidenceUnavailable = Boolean(eventsError) || events === null;
  const evidence = (evidenceUnavailable ? [] : events) as EvidenceEvent[];
  const documentHashValid =
    sha256(document.canonical_content_text) === document.document_sha256 &&
    verifyAcceptedTerms(content, document.schema_version);
  const eventChainValid = evidenceUnavailable
    ? null
    : evidence.at(-1)?.event_type === "document_generated" &&
      verifyEventChain(
        evidence,
        document.document_sha256,
        content.accepted_terms?.sha256,
      );

  const { data: substitution } = await dataClient
    .from("substitutions")
    .select("selected_at")
    .eq("id", content.substitution_id)
    .maybeSingle();

  return (
    <AgreementRegistered
      paymentHref={
        [
          content.parties.owner.profile_id,
          content.parties.substitute.profile_id,
        ].includes(identity.userId) &&
        documentHashValid &&
        eventChainValid
          ? `/acordos/${id}/pagamento`
          : undefined
      }
      content={content}
      schemaVersion={document.schema_version}
      generatedAt={document.generated_at}
      documentSha256={document.document_sha256}
      evidence={evidence}
      selectedAt={substitution?.selected_at ?? undefined}
      documentHashValid={documentHashValid}
      eventChainValid={eventChainValid}
      backHref={isAdministrator ? "/admin" : "/plantoes"}
    />
  );
}
