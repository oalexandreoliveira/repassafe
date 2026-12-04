import { z } from "zod";
import { brazilianStates } from "@/features/registration/schemas";
import type { ShiftStatus } from "@/styles/theme";

/** Pedido de grupo institucional feito por quem coordena uma escala. */
export type GroupRequestStatus =
  "requested" | "approved" | "rejected" | "cancelled";

export type GroupRequest = {
  id: string;
  institution_name: string;
  city: string;
  uf: string;
  group_name: string;
  requires_approval: boolean;
  status: GroupRequestStatus;
  requested_at: string;
  decided_at: string | null;
  /** Motivo da recusa, escrito pela equipe para quem pediu. */
  decision_reason: string | null;
  group_id: string | null;
  /** Nomes conferidos pela equipe na aprovação. */
  final_group_name: string | null;
  final_institution_name: string | null;
};

/** Resposta de group_request_context: quem pode pedir e os pedidos da pessoa. */
export type GroupRequestContext = {
  eligible: boolean;
  requests: GroupRequest[];
};

export const groupRequestStatusPresentation: Record<
  GroupRequestStatus,
  { tone: ShiftStatus; label: string }
> = {
  requested: { tone: "pending", label: "Em análise" },
  approved: { tone: "confirmed", label: "Grupo criado" },
  rejected: { tone: "cancelled", label: "Não aprovado" },
  cancelled: { tone: "empty", label: "Cancelado" },
};

export const GROUP_REQUEST_NOTES_MAX = 500;

const text = (min: number, max: number, message: string) =>
  z.string().trim().min(min, message).max(max, message);

export const groupRequestSchema = z.object({
  institutionName: text(
    3,
    120,
    "Informe o nome da instituição, com 3 a 120 caracteres.",
  ),
  city: text(2, 80, "Informe a cidade da instituição."),
  uf: z.enum(brazilianStates, { error: "Selecione a UF." }),
  groupName: text(3, 80, "Informe o setor ou a escala, com 3 a 80 caracteres."),
  requesterFunction: text(
    3,
    120,
    "Informe sua função na instituição, com 3 a 120 caracteres.",
  ),
  institutionalContact: text(
    5,
    160,
    "Informe um telefone ou e-mail da instituição, com 5 a 160 caracteres.",
  ),
  requiresApproval: z
    .enum(["yes", "no"], {
      error: "Escolha se os repasses precisam de aprovação.",
    })
    .transform((value) => value === "yes"),
  notes: z
    .string()
    .trim()
    .max(
      GROUP_REQUEST_NOTES_MAX,
      `Use até ${GROUP_REQUEST_NOTES_MAX} caracteres.`,
    )
    .optional()
    .transform((value) => value || null),
  confirm: z.literal("on", {
    error: "Confirme que coordena a escala ou tem autorização da instituição.",
  }),
});

export type GroupRequestField = keyof z.input<typeof groupRequestSchema>;

export type GroupRequestState = {
  status?: "error";
  message?: string;
  fieldErrors?: Partial<Record<GroupRequestField, string>>;
  /** O que a pessoa digitou, para refazer o formulário depois de um erro. */
  values?: Partial<Record<GroupRequestField, string>>;
  /** Muda a cada envio com erro: remonta o formulário com os valores acima. */
  attempt?: number;
};

/** Mensagens do banco traduzidas para a próxima ação da pessoa. */
export function groupRequestErrorMessage(databaseMessage: string) {
  if (databaseMessage.includes("aprovado e vigente"))
    return "Seu cadastro precisa estar aprovado e vigente para pedir um grupo.";
  if (databaseMessage.includes("3 pedidos em análise"))
    return "Você já tem 3 pedidos em análise. Aguarde a decisão ou cancele um deles.";
  if (databaseMessage.includes("10 pedidos em 30 dias"))
    return "Você atingiu o limite de 10 pedidos em 30 dias. Se precisar de mais grupos, fale com o suporte.";
  if (databaseMessage.includes("pedido em análise para este grupo"))
    return "Você já pediu este grupo nesta instituição. Aguarde a decisão da equipe.";
  return "Não foi possível enviar o pedido agora. Tente novamente.";
}
