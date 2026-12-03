import { z } from "zod";

/** Pendências que impedem o pedido de encerramento (private.account_closure_blockers). */
export type ClosureBlockerKind =
  | "administrative_access"
  | "open_offer"
  | "application"
  | "substitution"
  | "upcoming_shift"
  | "completion"
  | "occurrence"
  | "registered_pending"
  | "registered_upcoming"
  | "group_manager";

export type ClosureBlocker = {
  kind: ClosureBlockerKind;
  href: string | null;
  starts_at: string | null;
};

export type ClosureRequest = {
  id: string;
  requested_at: string;
  reason: string | null;
};

export type ClosureStatus = {
  request: ClosureRequest | null;
  blockers: ClosureBlocker[];
};

/** O que fazer em cada pendência, no lugar onde ela se resolve. */
export const blockerCopy: Record<
  ClosureBlockerKind,
  { title: string; action: string }
> = {
  administrative_access: {
    title: "Acesso administrativo ativo",
    action: "Peça a outra pessoa da administração para revogar o acesso.",
  },
  open_offer: {
    title: "Oferta publicada em aberto",
    action: "Cancele a oferta ou conclua a escolha do substituto.",
  },
  application: {
    title: "Candidatura em andamento",
    action: "Retire a candidatura ou responda à seleção.",
  },
  substitution: {
    title: "Repasse aguardando confirmação",
    action: "Responda ao repasse ou aguarde a decisão.",
  },
  upcoming_shift: {
    title: "Repasse confirmado ainda não realizado",
    action: "Aguarde o fim do plantão ou cancele o repasse pelo fluxo normal.",
  },
  completion: {
    title: "Realização aguardando confirmação",
    action: "Confirme ou conteste a realização do plantão.",
  },
  occurrence: {
    title: "Ocorrência em análise",
    action: "Aguarde a análise da equipe.",
  },
  registered_pending: {
    title: "Acordo registrado aguardando resposta",
    action: "Responda ao convite ou aguarde a aprovação.",
  },
  registered_upcoming: {
    title: "Acordo registrado ainda não realizado",
    action: "Aguarde o fim do plantão.",
  },
  group_manager: {
    title: "Gestão de grupo de colegas",
    action: "Transfira a gestão do grupo para outro participante.",
  },
};

export const CLOSURE_REASON_MAX = 500;

export const closureRequestSchema = z.object({
  confirm: z.literal("on", {
    error: "Confirme que entendeu o que acontece com a conta.",
  }),
  reason: z
    .string()
    .trim()
    .max(CLOSURE_REASON_MAX, `Use até ${CLOSURE_REASON_MAX} caracteres.`)
    .optional()
    .transform((value) => value || null),
});

export type ClosureState = {
  status?: "requested" | "cancelled" | "error";
  message?: string;
  fieldErrors?: Partial<Record<"confirm" | "reason", string>>;
};

/** Nome do arquivo baixado: repassafe-meus-dados-2026-12-03.json (dia em Fortaleza). */
export function exportFileName(now: Date) {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Fortaleza",
  }).format(now);
  return `repassafe-meus-dados-${day}.json`;
}
