import "server-only";
import {
  candidateProfileSchema,
  type CandidateProfile,
} from "@/features/shifts/candidate-profile";

import { redirect } from "next/navigation";
import { getVerifiedIdentity } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { loginPath } from "@/features/groups/invite-path";

export async function requireApprovedProfessional(destination?: string) {
  const identity = await getVerifiedIdentity();
  if (!identity) redirect(destination ? loginPath(destination) : "/entrar");

  const { data: profile } = await identity.supabase
    .from("profiles")
    .select("display_name,status,role,verification_valid_until")
    .eq("id", identity.userId)
    .single();
  if (
    !profile ||
    profile.status !== "approved" ||
    profile.role === "admin" ||
    (profile.role === "doctor" &&
      (!profile.verification_valid_until ||
        new Date(profile.verification_valid_until) <= new Date()))
  )
    redirect(
      destination
        ? `/cadastro/completar?proximo=${encodeURIComponent(destination)}`
        : "/painel",
    );

  return { ...identity, profile };
}

type ProfessionalProfile = {
  status: string;
  role: string;
  verification_valid_until: string | null;
};

function canStartCommitments(profile: ProfessionalProfile) {
  return (
    profile.status === "approved" &&
    (profile.role !== "doctor" ||
      (!!profile.verification_valid_until &&
        new Date(profile.verification_valid_until) > new Date()))
  );
}

/**
 * Parties keep reaching repasses already agreed: an expired verification or a
 * pending revalidation blocks only new commitments. The database checks that the
 * actor is a party of each closure command; suspension and rejection still block.
 */
export async function requireProfessionalParty(destination?: string) {
  const identity = await getVerifiedIdentity();
  if (!identity) redirect(destination ? loginPath(destination) : "/entrar");

  const { data: profile } = await identity.supabase
    .from("profiles")
    .select("display_name,status,role,verification_valid_until")
    .eq("id", identity.userId)
    .single();
  if (
    !profile ||
    profile.role === "admin" ||
    (profile.status !== "approved" && profile.status !== "pending")
  )
    redirect(
      destination
        ? `/cadastro/completar?proximo=${encodeURIComponent(destination)}`
        : "/painel",
    );

  return {
    ...identity,
    profile,
    canStartCommitments: canStartCommitments(profile),
  };
}

export async function listShiftWorkspace() {
  const identity = await requireApprovedProfessional();
  const [
    { data: offers, error: offersError },
    { data: applications, error: applicationsError },
    { data: substitutions, error: substitutionsError },
  ] = await Promise.all([
    identity.supabase
      .from("shift_offers")
      .select(
        "id,group_id,owner_id,starts_at,ends_at,sector,value_cents,status,published_at,groups(name,institutions(name))",
      )
      .in("status", ["open_normal", "open_emergency"])
      .gt("starts_at", new Date().toISOString())
      .order("starts_at"),
    identity.supabase
      .from("shift_applications")
      .select("id,offer_id,status")
      .eq("candidate_id", identity.userId),
    identity.supabase
      .from("substitutions")
      .select("id,offer_id,status,confirmation_deadline,owner_id,substitute_id")
      .order("created_at", { ascending: false }),
  ]);

  return {
    identity,
    offers: offers ?? [],
    applications: applications ?? [],
    substitutions: substitutions ?? [],
    /** Some list could not be loaded; screens show a retry state instead of "empty". */
    failed: Boolean(offersError || applicationsError || substitutionsError),
  };
}

/**
 * `parties: true` (the shift page) also opens the repasse to its owner and
 * substitute while their verification is expired or under revalidation, so they
 * can close what was agreed. Pages that start commitments keep the strict guard.
 */
export async function getShiftDetails(
  offerId: string,
  options: { parties?: boolean } = {},
) {
  const destination = `/plantoes/${offerId}`;
  const revalidate = () =>
    redirect(`/cadastro/completar?proximo=${encodeURIComponent(destination)}`);
  const identity = options.parties
    ? await requireProfessionalParty(destination)
    : {
        ...(await requireApprovedProfessional(destination)),
        canStartCommitments: true,
      };
  const { data: offer } = await identity.supabase
    .from("shift_offers")
    .select(
      "id,group_id,owner_id,starts_at,ends_at,sector,value_cents,payment_terms,payment_due_date,notes,status,published_at,groups(name,requires_approval,institutions(name))",
    )
    .eq("id", offerId)
    .single();
  if (!offer) {
    if (!identity.canStartCommitments) revalidate();
    return null;
  }

  const [
    { data: applications },
    { data: substitutions },
    { data: agreements },
  ] = await Promise.all([
    identity.supabase
      .from("shift_applications")
      .select("id,candidate_id,candidate_display_name,status,created_at")
      .eq("offer_id", offerId)
      .order("created_at"),
    identity.supabase
      .from("substitutions")
      .select(
        "id,status,owner_id,substitute_id,confirmation_deadline,substitute_confirmed_at,institutional_decided_at,cancellation_reason,terms_sha256,terms_content_text",
      )
      .eq("offer_id", offerId)
      .order("created_at", { ascending: false }),
    identity.supabase
      .from("shift_agreements")
      .select("id,snapshot,confirmed_at,owner_id,substitute_id")
      .eq("offer_id", offerId)
      .maybeSingle(),
  ]);
  if (
    !identity.canStartCommitments &&
    offer.owner_id !== identity.userId &&
    !(substitutions ?? []).some(
      (substitution) => substitution.substitute_id === identity.userId,
    )
  )
    revalidate();
  let candidateProfiles: Record<string, CandidateProfile> = {};
  let candidateProfilesFailed = false;
  if (offer.owner_id === identity.userId && applications?.length) {
    const result = await createAdminClient().rpc("offer_candidate_profiles", {
      target_offer: offerId,
      target_user: identity.userId,
    });
    // Strip unexpected fields before any profile reaches a rendered surface.
    const profiles = candidateProfileSchema.array().safeParse(result.data);
    candidateProfilesFailed = Boolean(result.error) || !profiles.success;
    candidateProfiles = Object.fromEntries(
      (!result.error && profiles.success ? profiles.data : []).map(
        (profile) => [profile.id, profile],
      ),
    );
  }
  const selectedSubstitution = substitutions?.[0];
  const [{ data: completion }, { data: occurrences }] = selectedSubstitution
    ? await Promise.all([
        identity.supabase
          .from("shift_completions")
          .select(
            "id,status,reported_by,reported_at,reported_by_owner,confirmed_by,confirmed_at",
          )
          .eq("substitution_id", selectedSubstitution.id)
          .maybeSingle(),
        identity.supabase
          .from("shift_occurrences")
          .select("id,category,description,status,decision,created_at")
          .eq("substitution_id", selectedSubstitution.id)
          .order("created_at", { ascending: false }),
      ])
    : [{ data: null }, { data: [] }];
  const { data: evaluations } = selectedSubstitution
    ? await identity.supabase
        .from("shift_evaluations")
        .select("id,evaluator_id,evaluator_role,created_at")
        .eq("substitution_id", selectedSubstitution.id)
    : { data: [] };

  const { data: approverMembership } = await identity.supabase
    .from("group_memberships")
    .select("id")
    .eq("group_id", offer.group_id)
    .eq("profile_id", identity.userId)
    .eq("role", "approver")
    .eq("active", true)
    .maybeSingle();

  let ownerTermsAcknowledged = false;
  if (offer.owner_id === identity.userId) {
    const { data: acknowledgments } = await createAdminClient()
      .from("audit_events")
      .select("id")
      .eq("entity_type", "shift_offer")
      .eq("entity_id", offerId)
      .eq("event_type", "shift_offer.terms_acknowledged")
      .eq("actor_id", identity.userId)
      .limit(1);
    ownerTermsAcknowledged = Boolean(acknowledgments?.length);
  }

  return {
    identity,
    offer,
    applications: (applications ?? []).map((application) => ({
      ...application,
      professional: candidateProfiles[application.candidate_id],
    })),
    candidateProfilesFailed,
    substitutions: substitutions ?? [],
    agreement: agreements,
    completion,
    evaluations: evaluations ?? [],
    occurrences: occurrences ?? [],
    isApprover: Boolean(approverMembership),
    ownerTermsAcknowledged,
  };
}
