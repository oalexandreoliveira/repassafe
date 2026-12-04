import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgreementRegistered } from "@/components/screens/agreement-registered";
import { NotificationsList } from "@/components/screens/notifications-list";
import { PublishShiftForm } from "@/components/screens/publish-shift-form";
import { ShiftDetail } from "@/components/screens/shift-detail";
import { ShiftMural } from "@/components/screens/shift-mural";
import { AgreementsList } from "@/components/screens/agreements-list";
import { ApplicationSent } from "@/components/screens/application-sent";
import { ChooseSubstitute } from "@/components/screens/choose-substitute";
import { PaymentTracking } from "@/components/screens/payment-tracking";
import {
  OwnerConditionsReview,
  SubstituteConditions,
} from "@/components/screens/conditions-confirmation";
import { MyPublished } from "@/components/screens/my-published";
import { AuthScreen } from "@/components/screens/auth-screen";
import { RegistrationOverview } from "@/components/screens/registration-overview";
import { NewPasswordForm } from "@/components/email-action-form";
import { MfaForm } from "@/components/mfa-form";
import {
  GroupCreateScreen,
  GroupDetailScreen,
  GroupInviteScreen,
  GroupsScreen,
} from "@/components/screens/groups";
import type { GroupDetail } from "@/features/groups/types";
import { offerPresentation } from "@/features/shifts/presentation";
import { AgendaEntryForm } from "@/components/agenda-entry-form";
import { AgendaScreen } from "@/components/screens/agenda";
import { AgendaEntryScreen } from "@/components/screens/agenda-entry";
import { AgendaAppPaymentScreen } from "@/components/screens/agenda-app-payment";
import { AgendaFeed } from "@/components/screens/agenda-feed";
import { AgendaReportScreen } from "@/components/screens/agenda-report";
import { OfferAlertsScreen } from "@/components/screens/offer-alerts";
import { CoverageScreen } from "@/components/screens/coverage";
import { PrivacyDataScreen } from "@/components/screens/privacy-data";
import { GroupRequestScreen } from "@/components/screens/group-request";
import type {
  GroupRequest,
  GroupRequestState,
} from "@/features/groups/requests";
import type { ClosureState } from "@/features/privacy/closure";
import type { Coverage } from "@/features/coverage/model";
import {
  defaultOfferAlerts,
  type OfferAlertsState,
} from "@/features/notifications/offer-alerts";
import type { FeedState } from "@/app/agenda/sincronizar/actions";
import { feedLinks } from "@/features/agenda/feed";
import { requireDevPages } from "../../enabled";
import {
  agendaAppPayReported,
  agendaAppReceive,
  agendaEmpty,
  agendaEntry,
  agendaFixture,
  agendaMonth,
  agendaSettledEntry,
  agendaToday,
  agendaYearEmpty,
  agendaYearReport,
} from "../agenda-fixtures";
import {
  agreementContent,
  applications,
  enfermaria,
  evidence,
  notifications,
  now,
  ownerId,
  prontoSocorro,
  uti,
  utiTerms,
  viewerId,
} from "../fixtures";

export const metadata: Metadata = {
  title: "Prévia de tela",
  robots: { index: false, follow: false },
};

/** Ação vazia: as prévias não enviam nada. */
async function noop() {
  "use server";
}

/** Ação vazia dos avisos de plantões: devolve o estado sem mudar nada. */
async function alertsPreview(state: OfferAlertsState) {
  "use server";
  return state;
}

/** Ação vazia do encerramento de conta: devolve o estado sem mudar nada. */
async function closurePreview(state: ClosureState) {
  "use server";
  return state;
}

/** Ação vazia do pedido de grupo: devolve o estado sem mudar nada. */
async function groupRequestPreview(state: GroupRequestState) {
  "use server";
  return state;
}

/** Ação vazia do cancelamento de pedido de grupo. */
async function cancelGroupRequestPreview() {
  "use server";
}

const groupRequests: GroupRequest[] = [
  {
    id: "7f6c3b1e-0000-4000-8000-000000000201",
    institution_name: "Hospital Exemplo",
    city: "Fortaleza",
    uf: "CE",
    group_name: "Emergência adulto",
    requires_approval: true,
    status: "requested",
    requested_at: "2026-12-02T13:00:00.000Z",
    decided_at: null,
    decision_reason: null,
    group_id: null,
    final_group_name: null,
    final_institution_name: null,
  },
  {
    id: "7f6c3b1e-0000-4000-8000-000000000202",
    institution_name: "Hospital Exemplo",
    city: "Fortaleza",
    uf: "CE",
    group_name: "UTI adulto",
    requires_approval: false,
    status: "approved",
    requested_at: "2026-11-20T13:00:00.000Z",
    decided_at: "2026-11-22T15:00:00.000Z",
    decision_reason: null,
    group_id: "7f6c3b1e-0000-4000-8000-000000000003",
    final_group_name: "UTI adulto",
    final_institution_name: "Hospital Exemplo (Fortaleza/CE)",
  },
  {
    id: "7f6c3b1e-0000-4000-8000-000000000203",
    institution_name: "Clínica Modelo",
    city: "Caucaia",
    uf: "CE",
    group_name: "Pediatria",
    requires_approval: true,
    status: "rejected",
    requested_at: "2026-11-10T13:00:00.000Z",
    decided_at: "2026-11-12T15:00:00.000Z",
    decision_reason:
      "Não conseguimos confirmar a função com a instituição. Peça à diretoria que responda ao contato do Repassafe e envie um novo pedido.",
    group_id: null,
    final_group_name: null,
    final_institution_name: null,
  },
];

/** Ação vazia da agenda sincronizada: devolve o estado sem mudar nada. */
async function feedPreview(state: FeedState) {
  "use server";
  return state;
}

/** Cobertura de um aprovador: um pedido para hoje à noite, um para depois. */
const coverage: Coverage = {
  groups: [
    { id: "g-uti", name: "Plantão UTI Adulto" },
    { id: "g-ps", name: "Pronto-socorro Central" },
  ],
  pending: [
    {
      key: "mural:1",
      source: "mural",
      title: "UTI · Hospital São Lucas",
      groupName: "Plantão UTI Adulto",
      startsAt: "2026-10-10T22:00:00.000Z",
      endsAt: "2026-10-11T10:00:00.000Z",
      href: "/dev/telas/s03-coordenacao",
    },
    {
      key: "registered:2",
      source: "registered",
      title: "Clínica médica · Hospital Regional",
      groupName: "Pronto-socorro Central",
      startsAt: "2026-10-14T10:00:00.000Z",
      endsAt: "2026-10-14T22:00:00.000Z",
      href: "/dev/telas/acordos",
    },
  ],
  open: [
    {
      key: "open:3",
      source: "mural",
      title: "Pronto-socorro · Hospital Regional",
      groupName: "Pronto-socorro Central",
      startsAt: "2026-10-11T10:00:00.000Z",
      endsAt: "2026-10-11T22:00:00.000Z",
      href: "/dev/telas/s03",
      offerStatus: "open_emergency",
    },
    {
      key: "open:4",
      source: "mural",
      title: "UTI · Hospital São Lucas",
      groupName: "Plantão UTI Adulto",
      startsAt: "2026-10-17T22:00:00.000Z",
      endsAt: "2026-10-18T10:00:00.000Z",
      href: "/dev/telas/s03",
      offerStatus: "open_normal",
    },
  ],
  confirmed: 6,
  failed: false,
};

const detailActions = {
  apply: noop,
  withdrawApplication: noop,
  cancelOffer: noop,
  decideSubstitution: noop,
  reportCompletion: noop,
  confirmCompletion: noop,
  disputeCompletion: noop,
  submitEvaluation: noop,
  cancelConfirmedSubstitution: noop,
  substituteWithdrawal: noop,
};

const mural = [uti, prontoSocorro, enfermaria]
  .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  .map((offer) => ({
    offer,
    isOwner: false,
    status: offerPresentation({ offerStatus: offer.status, view: "mural" }),
  }));

const groups = [
  {
    id: "20000000-0000-4000-8000-000000000001",
    name: "Plantonistas UTI",
    institutionName: "Hospital Exemplo",
    requiresApproval: true,
  },
];

const draft = {
  sector: "UTI Adulto",
  date: "2026-10-10",
  start: "19:00",
  end: "07:00",
  value: "1200,00",
  dueDate: "2026-11-10",
  paymentTerms: "Transferência em até 30 dias após o plantão",
  notes: "Passagem presencial às 18h45 com a equipe de enfermagem.",
};

const previewRequestId = "00000000-0000-4000-8000-000000000000";
const previewToken = "Q2xpcXVlLWFxdWktcGFyYS1lbnRyYXItbm8tZ3J1cG8";
const peerGroup: GroupDetail = {
  eligible: true,
  role: "manager",
  group: {
    id: "7f6c3b1e-0000-4000-8000-000000000001",
    name: "Plantonistas UTI Adulto",
    kind: "peer",
    active: true,
    requires_approval: false,
    created_at: "2026-10-01T12:00:00.000Z",
    institution_name: null,
  },
  members: [
    {
      profile_id: "1",
      display_name: "Ana Moreira",
      role: "manager",
      verified: true,
      is_self: true,
      joined_at: "2026-10-01T12:00:00.000Z",
    },
    {
      profile_id: "2",
      display_name: "Bruno Lima",
      role: "doctor",
      verified: true,
      is_self: false,
      joined_at: "2026-10-03T12:00:00.000Z",
    },
    {
      profile_id: "3",
      display_name: "Carla Souza",
      role: "doctor",
      verified: false,
      is_self: false,
      joined_at: "2026-10-05T12:00:00.000Z",
    },
  ],
  invites: [
    {
      id: "inv-1",
      created_at: "2026-10-06T12:00:00.000Z",
      expires_at: "2026-10-13T12:00:00.000Z",
      use_count: 2,
      max_uses: 500,
    },
  ],
  open_offers: 0,
};

const screens: Record<string, () => React.ReactNode> = {
  agenda: () => (
    <AgendaScreen
      agenda={agendaFixture}
      filter="tudo"
      isCurrent
      failed={false}
      unread={false}
      canPublish
    />
  ),
  "agenda-vazia": () => (
    <AgendaScreen
      agenda={agendaEmpty}
      filter="tudo"
      isCurrent={false}
      failed={false}
      unread={false}
      canPublish
    />
  ),
  "agenda-novo": () => (
    <AgendaEntryForm
      mode="create"
      requestId="5a0e1c2d-0000-4000-8000-0000000000ff"
      initialMonth={agendaMonth}
      today={agendaToday}
      backHref="/dev/telas/agenda"
      initial={{
        kind: "own",
        dates: ["2026-11-18", "2026-11-25"],
        start: "19:00",
        end: "07:00",
        location: "",
        sector: "",
        value: "",
        dueMode: "days",
        dueDate: "",
        dueDays: "60",
        paymentMethod: "",
        counterparty: "",
        notes: "",
        reminder: { enabled: true, leadDays: 3, repeatDays: 7 },
      }}
    />
  ),
  "agenda-detalhe": () => (
    <AgendaEntryScreen
      entry={agendaEntry}
      today={agendaToday}
      startsInFuture={false}
    />
  ),
  "agenda-recebido": () => (
    <AgendaEntryScreen
      entry={agendaSettledEntry}
      today={agendaToday}
      startsInFuture={false}
    />
  ),
  "agenda-repassar": () => (
    <AgendaEntryScreen
      entry={agendaEntry}
      today={agendaToday}
      startsInFuture
      canPublish
    />
  ),
  "agenda-repassado": () => (
    <AgendaEntryScreen
      entry={agendaEntry}
      today={agendaToday}
      startsInFuture
      handover={{
        state: "confirmed",
        href: "/dev/telas/plantao",
        paymentHref: "/dev/telas/agenda-app-paga",
        recordKey: "mural:fixture",
      }}
    />
  ),
  "agenda-app-recebe": () => (
    <AgendaAppPaymentScreen
      shift={agendaAppReceive}
      trackingHref="/dev/telas/pagamento"
      reminder={{ enabled: true, leadDays: 0, repeatDays: 7 }}
      today={agendaToday}
    />
  ),
  "agenda-app-paga": () => (
    <AgendaAppPaymentScreen
      shift={agendaAppPayReported}
      trackingHref="/dev/telas/acordos"
      reminder={{ enabled: true, leadDays: 0, repeatDays: 7 }}
      today={agendaToday}
    />
  ),
  grupos: () => (
    <GroupsScreen
      approved
      canPublish
      overview={{
        eligible: true,
        groups: [
          {
            id: peerGroup.group.id,
            name: peerGroup.group.name,
            kind: "peer",
            active: true,
            role: "manager",
            requires_approval: false,
            institution_name: null,
            member_count: 3,
          },
          {
            id: "7f6c3b1e-0000-4000-8000-000000000002",
            name: "Clínica médica — noturno",
            kind: "peer",
            active: false,
            role: "doctor",
            requires_approval: false,
            institution_name: null,
            member_count: 8,
          },
          {
            id: "7f6c3b1e-0000-4000-8000-000000000003",
            name: "Plantonistas UTI",
            kind: "institutional",
            active: true,
            role: "doctor",
            requires_approval: true,
            institution_name: "Hospital Exemplo",
            member_count: null,
          },
        ],
      }}
    />
  ),
  "grupos-pedidos": () => (
    <GroupsScreen
      approved
      canPublish
      overview={{ eligible: true, groups: [] }}
      requests={{ eligible: true, requests: groupRequests }}
      cancelRequestAction={cancelGroupRequestPreview}
    />
  ),
  "grupo-pedir": () => (
    <GroupRequestScreen eligible action={groupRequestPreview} />
  ),
  "grupo-pedir-sem-cadastro": () => (
    <GroupRequestScreen eligible={false} action={groupRequestPreview} />
  ),
  "grupo-institucional-aprovador": () => (
    <GroupDetailScreen
      detail={{
        eligible: true,
        role: "approver",
        group: {
          id: "7f6c3b1e-0000-4000-8000-000000000003",
          name: "UTI adulto",
          kind: "institutional",
          active: true,
          requires_approval: true,
          created_at: "2026-11-22T15:00:00.000Z",
          institution_name: "Hospital Exemplo (Fortaleza/CE)",
        },
      }}
      approved
      canPublish
      preview
    />
  ),
  "grupos-vazio": () => (
    <GroupsScreen
      approved
      canPublish
      overview={{ eligible: true, groups: [] }}
    />
  ),
  "grupo-novo": () => (
    <GroupCreateScreen eligible requestId={previewRequestId} preview />
  ),
  "grupo-gestor": () => (
    <GroupDetailScreen
      detail={peerGroup}
      approved
      canPublish
      preview
      previewInvitePath={`/grupos/convite/${previewToken}`}
    />
  ),
  "grupo-membro": () => (
    <GroupDetailScreen
      detail={{
        ...peerGroup,
        role: "doctor",
        invites: undefined,
        open_offers: undefined,
        members: peerGroup.members?.map((member) => ({
          ...member,
          is_self: member.profile_id === "2",
        })),
      }}
      approved
      canPublish
      preview
    />
  ),
  "grupo-institucional": () => (
    <GroupDetailScreen
      detail={{
        eligible: true,
        role: "doctor",
        group: {
          id: "7f6c3b1e-0000-4000-8000-000000000003",
          name: "Plantonistas UTI",
          kind: "institutional",
          active: true,
          requires_approval: true,
          created_at: "2026-09-01T12:00:00.000Z",
          institution_name: "Hospital Exemplo",
        },
      }}
      approved
      canPublish
      preview
    />
  ),
  convite: () => (
    <GroupInviteScreen
      token={previewToken}
      requestId={previewRequestId}
      previewMode
      preview={{
        status: "open",
        group_name: peerGroup.group.name,
        manager_name: "Ana Moreira",
        member_count: 3,
        expires_at: "2026-10-13T12:00:00.000Z",
      }}
    />
  ),
  "convite-pendente": () => (
    <GroupInviteScreen
      token={previewToken}
      requestId={previewRequestId}
      previewMode
      preview={{
        status: "ineligible",
        group_name: peerGroup.group.name,
        manager_name: "Ana Moreira",
        member_count: 3,
        expires_at: "2026-10-13T12:00:00.000Z",
      }}
    />
  ),
  "convite-indisponivel": () => (
    <GroupInviteScreen
      token={previewToken}
      requestId={previewRequestId}
      previewMode
      preview={{ status: "unavailable" }}
    />
  ),
  "convite-sem-login": () => (
    <GroupInviteScreen
      token={previewToken}
      requestId={previewRequestId}
      previewMode
      preview={null}
    />
  ),
  s02: () => (
    <ShiftMural
      items={mural}
      totalCount={mural.length}
      groupsCount={3}
      unread
      canPublish
      filter="semana"
      now={now}
    />
  ),
  "s02-vazio": () => (
    <ShiftMural
      items={[]}
      totalCount={0}
      groupsCount={3}
      unread={false}
      canPublish
      filter="semana"
      now={now}
    />
  ),
  "s02-erro": () => (
    <ShiftMural
      items={[]}
      totalCount={0}
      groupsCount={3}
      unread={false}
      canPublish
      filter="semana"
      failed
      now={now}
    />
  ),
  s03: () => (
    <ShiftDetail
      offer={uti}
      viewerId={viewerId}
      isApprover={false}
      ownerTermsAcknowledged={false}
      applications={[]}
      hasAgreementDocument={false}
      hasEvaluated={false}
      occurrences={[]}
      now={now}
      actions={detailActions}
    />
  ),
  "s03-sobreposto": () => (
    <ShiftDetail
      offer={uti}
      viewerId={viewerId}
      isApprover={false}
      ownerTermsAcknowledged={false}
      applications={[]}
      hasAgreementDocument={false}
      hasEvaluated={false}
      occurrences={[]}
      scheduleConflicts={[
        {
          key: "personal:preview",
          title: "Enfermaria · Hospital São Domingos",
          startsAt: uti.startsAt,
          endsAt: uti.endsAt,
          href: "/dev/telas/agenda",
        },
      ]}
      now={now}
      actions={detailActions}
    />
  ),
  "s03-titular": () => (
    <ShiftDetail
      offer={{ ...uti, ownerId: viewerId }}
      viewerId={viewerId}
      isApprover={false}
      ownerTermsAcknowledged
      applications={applications}
      hasAgreementDocument={false}
      hasEvaluated={false}
      occurrences={[]}
      now={now}
      actions={detailActions}
    />
  ),
  "s03-substituto": () => (
    <ShiftDetail
      offer={{ ...uti, status: "selection_in_progress" }}
      viewerId={viewerId}
      isApprover={false}
      ownerTermsAcknowledged
      applications={[]}
      substitution={{
        id: "40000000-0000-4000-8000-000000000001",
        status: "pending_substitute_confirmation",
        owner_id: ownerId,
        substitute_id: viewerId,
        confirmation_deadline: "2026-10-10T18:00:00.000Z",
      }}
      hasAgreementDocument={false}
      hasEvaluated={false}
      occurrences={[]}
      now={now}
      actions={detailActions}
    />
  ),
  "s03-coordenacao": () => (
    <ShiftDetail
      offer={{ ...uti, status: "selection_in_progress" }}
      viewerId="00000000-0000-4000-8000-000000000099"
      isApprover
      ownerTermsAcknowledged={false}
      applications={[]}
      substitution={{
        id: "40000000-0000-4000-8000-000000000001",
        status: "pending_institutional_approval",
        owner_id: ownerId,
        substitute_id: viewerId,
        confirmation_deadline: "2026-10-10T18:00:00.000Z",
        terms_sha256: utiTerms.sha256,
      }}
      hasAgreementDocument={false}
      hasEvaluated={false}
      occurrences={[]}
      now={now}
      actions={detailActions}
    />
  ),
  s05: () => (
    <PublishShiftForm
      action={noop}
      commandId="preview"
      groups={groups}
      minDate="2026-10-10"
      initialValues={draft}
    />
  ),
  s06: () => (
    <PublishShiftForm
      action={noop}
      commandId="preview"
      groups={groups}
      minDate="2026-10-10"
      initialValues={draft}
      initialStep={2}
    />
  ),
  s10: () => (
    <AgreementRegistered
      content={agreementContent}
      schemaVersion="1.0"
      generatedAt="2026-10-10T21:15:30.000Z"
      documentSha256={"3f9a6b0c1d2e3f40".repeat(4)}
      evidence={evidence}
      selectedAt="2026-10-10T19:40:00.000Z"
      documentHashValid
      eventChainValid
      backHref="/dev/telas"
    />
  ),
  s11: () => (
    <NotificationsList
      notifications={notifications}
      onlyUnread={false}
      hasUnread
      markAllRead={noop}
      now={now}
    />
  ),
  s04: () => (
    <ApplicationSent
      offer={uti}
      applicationId="30000000-0000-4000-8000-000000000001"
      withdraw={noop}
    />
  ),
  s07: () => (
    <MyPublished
      tab="abertos"
      counts={{ abertos: 2, andamento: 1, registrados: 4 }}
      items={[
        {
          offer: prontoSocorro,
          activeApplications: 3,
          status: offerPresentation({
            offerStatus: "open_normal",
            view: "owner",
            activeApplications: 3,
          }),
        },
        {
          offer: enfermaria,
          activeApplications: 0,
          status: offerPresentation({
            offerStatus: "open_normal",
            view: "owner",
          }),
        },
      ]}
      unread
      published
      canPublish
      now={now}
    />
  ),
  s08: () => (
    <ChooseSubstitute offer={uti} applications={applications} now={now} />
  ),
  "s09-titular": () => (
    <OwnerConditionsReview
      offer={uti}
      applicationId={applications[0].id}
      candidateName={applications[0].candidate_display_name}
      candidateProfile={applications[0].professional}
      now={now}
      select={noop}
    />
  ),
  "s09-substituto": () => (
    <SubstituteConditions
      offer={uti}
      terms={utiTerms}
      substitutionId="40000000-0000-4000-8000-000000000001"
      confirm={noop}
    />
  ),
  "cadastro-completar": () => (
    <RegistrationOverview
      smsEnabled={false}
      user={{
        email: "ana.moreira@exemplo.com",
        email_confirmed_at: "2026-10-01T12:00:00.000Z",
        phone: undefined,
        phone_confirmed_at: undefined,
      }}
      registration={{
        draft: {
          state: "changes_requested",
          revision: 2,
          photo_path: null,
          cpf: null,
          data: {
            civilName: "Ana Moreira",
            displayName: "Dra. Ana Moreira",
            practicesMedicine: "yes",
            crmNumber: "123456",
            crmState: "MA",
          },
          correction_fields: {
            cpf: "Confira os 11 números do CPF.",
          },
        },
        acceptances: [],
        decisions: [
          {
            revision: 1,
            outcome: "changes_requested",
            fields: { cpf: "Confira os 11 números do CPF." },
            decided_at: "2026-10-05T12:00:00.000Z",
          },
        ],
      }}
    />
  ),
  "senha-nova": () => (
    <AuthScreen title="Defina uma nova senha">
      <NewPasswordForm />
    </AuthScreen>
  ),
  mfa: () => (
    <AuthScreen
      title="Verificação em duas etapas"
      intro="Confirme sua identidade para abrir a administração."
    >
      <MfaForm factorId="preview" />
    </AuthScreen>
  ),
  pagamento: () => (
    <PaymentTracking
      id={agreementContent.agreement_id}
      userId={ownerId}
      owner
      amount={120000}
      terms="Quem repassa paga a quem assume até 10/11/2026. A data-limite vale mesmo se o hospital atrasar o pagamento. Transferência bancária."
      dueDate="2026-11-10"
      events={[]}
      today="2026-10-30"
      requestIds={{
        payment: previewRequestId,
        receive: previewRequestId,
        dispute: previewRequestId,
        source_delay: previewRequestId,
      }}
    />
  ),
  "pagamento-anterior": () => (
    <PaymentTracking
      id={agreementContent.agreement_id}
      userId={ownerId}
      owner
      amount={120000}
      terms="Pagamento em até 30 dias após o repasse do hospital, por transferência."
      dueDate={null}
      events={[
        {
          id: "20000000-0000-4000-8000-000000000001",
          actor_id: viewerId,
          kind: "payment",
          created_at: "2026-10-28T13:00:00.000Z",
          paid_on: "2026-10-28",
          amount_cents: 120000,
          description: null,
        },
      ]}
      today="2026-10-30"
      requestIds={{
        payment: previewRequestId,
        receive: previewRequestId,
        dispute: previewRequestId,
        source_delay: previewRequestId,
      }}
    />
  ),
  "avisos-plantoes": () => (
    <OfferAlertsScreen alerts={defaultOfferAlerts} action={alertsPreview} />
  ),
  "avisos-plantoes-escolhidos": () => (
    <OfferAlertsScreen
      alerts={{
        enabled: true,
        sectors: ["UTI", "Pronto-socorro"],
        periods: ["night"],
        weekdays: [5, 6, 0],
        minValueCents: 150000,
        emergencyOnly: false,
      }}
      action={alertsPreview}
    />
  ),
  cobertura: () => <CoverageScreen coverage={coverage} now={now} />,
  "perfil-dados": () => (
    <PrivacyDataScreen
      status={{ request: null, blockers: [] }}
      closed={false}
      action={closurePreview}
    />
  ),
  "perfil-dados-pendencias": () => (
    <PrivacyDataScreen
      status={{
        request: null,
        blockers: [
          {
            kind: "open_offer",
            href: "/dev/telas/s03",
            starts_at: "2026-10-14T10:00:00.000Z",
          },
          {
            kind: "upcoming_shift",
            href: "/dev/telas/s03-substituto",
            starts_at: "2026-10-17T22:00:00.000Z",
          },
          {
            kind: "group_manager",
            href: "/dev/telas/grupo-gestor",
            starts_at: null,
          },
        ],
      }}
      closed={false}
      action={closurePreview}
    />
  ),
  "perfil-dados-pedido": () => (
    <PrivacyDataScreen
      status={{
        request: {
          id: "preview",
          requested_at: "2026-10-10T12:00:00.000Z",
          reason: null,
        },
        blockers: [],
      }}
      closed={false}
      action={closurePreview}
    />
  ),
  "cobertura-vazia": () => (
    <CoverageScreen
      coverage={{
        groups: coverage.groups.slice(0, 1),
        pending: [],
        open: [],
        confirmed: 0,
        failed: false,
      }}
      now={now}
    />
  ),
  "agenda-relatorio": () => (
    <AgendaReportScreen
      report={agendaYearReport}
      failed={false}
      currentYear={2026}
    />
  ),
  "agenda-relatorio-vazio": () => (
    <AgendaReportScreen
      report={agendaYearEmpty}
      failed={false}
      currentYear={2026}
    />
  ),
  "agenda-sincronizar": () => <AgendaFeed status={null} action={feedPreview} />,
  "agenda-sincronizar-gerado": () => (
    <AgendaFeed
      status={null}
      action={feedPreview}
      initialState={{
        links: feedLinks("x".repeat(43), "https://www.repassafe.com.br"),
      }}
    />
  ),
  "agenda-sincronizar-ativo": () => (
    <AgendaFeed
      status={{
        createdAt: "2026-12-01T13:00:00.000Z",
        lastAccessedAt: "2026-12-03T11:20:00.000Z",
      }}
      action={feedPreview}
    />
  ),
  acordos: () => (
    <AgreementsList
      unread={false}
      canPublish
      agreements={[
        {
          id: agreementContent.agreement_id,
          offerId: uti.id,
          role: "owner",
          confirmedAt: agreementContent.agreement_confirmed_at,
          sector: "UTI Adulto",
          startsAt: uti.startsAt,
          endsAt: uti.endsAt,
          groupName: "Plantonistas UTI",
          hasDocument: true,
        },
        {
          id: "7d1c2e9a-5b3f-4c8d-9e0a-1b2c3d4e5f61",
          offerId: enfermaria.id,
          role: "substitute",
          confirmedAt: "2026-10-08T15:00:00.000Z",
          sector: "Enfermaria",
          startsAt: enfermaria.startsAt,
          endsAt: enfermaria.endsAt,
          hasDocument: true,
        },
      ]}
    />
  ),
};

export default async function ScreenPreviewPage({
  params,
}: {
  params: Promise<{ tela: string }>;
}) {
  await requireDevPages();
  const { tela } = await params;
  const render = screens[tela];
  if (!render) notFound();
  return render();
}
