import { z } from "zod";
import type { OfferSummary } from "./offer-view";

/**
 * Condições congeladas na seleção do substituto (`substitutions.terms_content_text`).
 * A tela de aceite e a decisão da coordenação mostram estes termos e devolvem o
 * mesmo hash; o banco recusa qualquer outra versão.
 */
export const TERMS_HASH_PATTERN = /^[0-9a-f]{64}$/;

export const acceptedTermsSchema = z.object({
  schema_version: z.literal("1.0"),
  substitution_id: z.string(),
  offer_id: z.string(),
  owner_id: z.string(),
  substitute_id: z.string(),
  selected_at: z.string(),
  group: z
    .object({
      id: z.string(),
      name: z.string(),
      institution_name: z.string().nullable(),
      requires_approval: z.boolean(),
    })
    .nullable(),
  terms: z.object({
    starts_at: z.string(),
    ends_at: z.string(),
    sector: z.string(),
    value_cents: z.number().int(),
    payment_terms: z.string(),
    payment_due_date: z.string().nullable(),
    notes: z.string().nullable(),
  }),
});

export type AcceptedTerms = z.infer<typeof acceptedTermsSchema>;

/** Versão exibida ao substituto: o resumo da oferta montado só a partir dos termos congelados. */
export type DisplayedTerms = {
  sha256: string;
  offer: OfferSummary;
};

export function parseAcceptedTerms(text: string): AcceptedTerms | null {
  try {
    const parsed = acceptedTermsSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Resumo de oferta com os valores congelados; estado e identificadores vêm da oferta atual. */
export function termsOfferSummary(
  terms: AcceptedTerms,
  offer: Pick<OfferSummary, "id" | "ownerId" | "status">,
): OfferSummary {
  return {
    id: offer.id,
    ownerId: offer.ownerId,
    status: offer.status,
    sector: terms.terms.sector,
    startsAt: terms.terms.starts_at,
    endsAt: terms.terms.ends_at,
    valueCents: terms.terms.value_cents,
    paymentTerms: terms.terms.payment_terms,
    notes: terms.terms.notes ?? undefined,
    groupId: terms.group?.id,
    groupName: terms.group?.name,
    institutionName: terms.group?.institution_name ?? undefined,
    requiresApproval: Boolean(terms.group?.requires_approval),
  };
}
