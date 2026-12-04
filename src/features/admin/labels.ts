import type { ShiftStatus } from "@/styles/theme";

export const groupRoleLabel: Record<string, string> = {
  doctor: "Médico",
  approver: "Aprovador",
  manager: "Gestor do grupo",
};

export const profileStatusLabel: Record<string, string> = {
  pending: "Aguardando verificação",
  approved: "Cadastro aprovado",
  changes_requested: "Correção solicitada",
  rejected: "Cadastro não aprovado",
  suspended: "Acesso suspenso",
  closed: "Conta encerrada",
};

export const auditEventLabels: Record<string, string> = {
  "administration.access_granted": "Acesso administrativo concedido",
  "administration.access_updated": "Acesso administrativo atualizado",
  "administration.access_revoked": "Acesso administrativo revogado",
  "profile.reviewed": "Cadastro profissional revisado",
  "profile.updated": "Dados profissionais atualizados",
  "crm.verification.recorded": "Consulta de CRM registrada",
  "institution.created": "Instituição criada",
  "group.created": "Grupo criado",
  "group.updated": "Grupo atualizado",
  "membership.upserted": "Vínculo institucional registrado",
  "membership.updated": "Vínculo institucional atualizado",
  "membership.activated": "Vínculo institucional ativado",
  "membership.deactivated": "Vínculo institucional desativado",
  "offer.published": "Plantão publicado",
  "offer.cancelled": "Oferta cancelada",
  "application.submitted": "Candidatura recebida",
  "application.selected": "Profissional selecionado",
  "substitution.confirmed": "Repasse confirmado",
  "substitution.approved": "Repasse aprovado pela instituição",
  "registration.submitted": "Cadastro enviado para análise",
  "registration.reviewed": "Decisão cadastral registrada",
  "support.created": "Solicitação de suporte recebida",
  "support.answered": "Solicitação de suporte respondida",
  "privacy.data_exported": "Cópia dos dados pessoais gerada",
  "account.closure_requested": "Encerramento de conta pedido",
  "account.closure_cancelled": "Pedido de encerramento cancelado",
  "account.closed": "Conta encerrada",
  "group_request.submitted": "Grupo institucional pedido",
  "group_request.cancelled": "Pedido de grupo cancelado",
  "group_request.approved": "Pedido de grupo aprovado",
  "group_request.rejected": "Pedido de grupo recusado",
};
export const auditEntityLabels: Record<string, string> = {
  profile: "Cadastro profissional",
  institution: "Instituição",
  group: "Grupo",
  group_membership: "Vínculo",
  membership: "Vínculo",
  shift_offer: "Oferta de plantão",
  shift_application: "Candidatura",
  substitution: "Repasse",
  shift_substitution: "Repasse",
  administrative_access: "Acesso administrativo",
  registration: "Cadastro",
  support_request: "Suporte",
  authentication: "Conta",
  account: "Conta",
  group_request: "Pedido de grupo",
};

/** Situação cadastral na paleta de status do design system (cor + texto). */
export function profileStatusPresentation(status: string): {
  tone: ShiftStatus;
  label: string;
} {
  const label = profileStatusLabel[status] ?? status;
  switch (status) {
    case "approved":
      return { tone: "confirmed", label };
    case "pending":
    case "changes_requested":
      return { tone: "pending", label };
    case "rejected":
    case "suspended":
      return { tone: "cancelled", label };
    default:
      return { tone: "empty", label };
  }
}
