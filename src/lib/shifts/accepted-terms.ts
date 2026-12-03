import "server-only";
import { createHash } from "node:crypto";
import {
  parseAcceptedTerms,
  termsOfferSummary,
  type DisplayedTerms,
} from "@/features/shifts/accepted-terms";
import type { OfferSummary } from "@/features/shifts/offer-view";

export type FrozenTermsRow = {
  id: string;
  terms_sha256?: string | null;
  terms_content_text?: string | null;
};

/**
 * Termos congelados na seleção, conferidos contra o hash antes de chegar à tela.
 * Seleções anteriores a 02/12/2026 não têm termos e devolvem null (fluxo 1.0).
 */
export function displayedTerms(
  substitution: FrozenTermsRow,
  offer: OfferSummary,
): DisplayedTerms | null {
  const { terms_sha256: hash, terms_content_text: text } = substitution;
  if (!hash && !text) return null;
  const terms = text ? parseAcceptedTerms(text) : null;
  if (
    !hash ||
    !text ||
    !terms ||
    createHash("sha256").update(text, "utf8").digest("hex") !== hash ||
    terms.substitution_id !== substitution.id ||
    terms.offer_id !== offer.id
  )
    throw new Error(
      "Não foi possível conferir as condições registradas. Tente novamente.",
    );
  return { sha256: hash, offer: termsOfferSummary(terms, offer) };
}
