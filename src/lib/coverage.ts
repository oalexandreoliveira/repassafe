import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  COVERAGE_DAYS,
  sortCoverage,
  type Coverage,
  type CoverageItem,
} from "@/features/coverage/model";
import { offerTitle } from "@/features/shifts/offer-view";

type One<T> = T | T[] | null;
const one = <T>(value: One<T>) => (Array.isArray(value) ? value[0] : value);
type GroupRow = { name: string; institutions: One<{ name: string }> };

type OfferRow = {
  id: string;
  group_id: string;
  starts_at: string;
  ends_at: string;
  sector: string;
  status: string;
};

/**
 * Lê, com a sessão da própria pessoa (RLS), a cobertura dos grupos em que ela é
 * aprovadora ativa. Sem vínculo de aprovação, devolve grupos vazios.
 */
export async function loadCoverage(
  supabase: SupabaseClient,
  userId: string,
  now = new Date(),
): Promise<Coverage> {
  const { data: memberships, error: membershipError } = await supabase
    .from("group_memberships")
    .select("group_id,groups(name,institutions(name))")
    .eq("profile_id", userId)
    .eq("active", true)
    .eq("role", "approver");
  const rows = (memberships ?? []).map((row) => {
    const group = one(row.groups as One<GroupRow>);
    return {
      id: row.group_id as string,
      name: group?.name ?? "Grupo",
      institutionName: one(group?.institutions ?? null)?.name,
    };
  });
  const groups = rows.map(({ id, name }) => ({ id, name }));
  if (!groups.length)
    return {
      groups,
      pending: [],
      open: [],
      confirmed: 0,
      failed: Boolean(membershipError),
    };

  const ids = groups.map((group) => group.id);
  const groupName = new Map(groups.map((group) => [group.id, group.name]));
  const institution = new Map(rows.map((row) => [row.id, row.institutionName]));
  /** "Setor · Hospital", como no mural (design/SCREENS.md). */
  const title = (offer: OfferRow) =>
    offerTitle({
      sector: offer.sector,
      institutionName: institution.get(offer.group_id),
    });
  const nowIso = now.toISOString();
  const untilIso = new Date(
    now.valueOf() + COVERAGE_DAYS * 86_400_000,
  ).toISOString();
  const offerColumns = "id,group_id,starts_at,ends_at,sector,status";

  const [substitutions, external, open, confirmedExternal, agreements] =
    await Promise.all([
      supabase
        .from("substitutions")
        .select("id,offer_id")
        .in("group_id", ids)
        .eq("status", "pending_institutional_approval"),
      supabase
        .from("external_agreements")
        .select("id,group_id,location,sector,starts_at,ends_at")
        .in("group_id", ids)
        // Acordo registrado não se encerra no início do plantão: segue pendente.
        .eq("status", "pending_approval"),
      supabase
        .from("shift_offers")
        .select(offerColumns)
        .in("group_id", ids)
        .in("status", [
          "open_normal",
          "open_emergency",
          "selection_in_progress",
        ])
        .gt("starts_at", nowIso)
        .lt("starts_at", untilIso)
        .order("starts_at"),
      supabase
        .from("external_agreements")
        .select("id", { count: "exact", head: true })
        .in("group_id", ids)
        .eq("status", "confirmed")
        .gt("starts_at", nowIso)
        .lt("starts_at", untilIso),
      // Instantâneo do acordo em ISO UTC: a comparação de texto segue a ordem do tempo.
      supabase
        .from("shift_agreements")
        .select("id,substitution_id")
        .in("group_id", ids)
        .gt("snapshot->>starts_at", nowIso)
        .lt("snapshot->>starts_at", untilIso),
    ]);
  const agreementSubstitutions = (
    (agreements.data ?? []) as { substitution_id: string }[]
  ).map((row) => row.substitution_id);
  const confirmedMural = agreementSubstitutions.length
    ? await supabase
        .from("substitutions")
        .select("id", { count: "exact", head: true })
        .in("id", agreementSubstitutions)
        .eq("status", "confirmed")
    : { count: 0, error: null };

  const substitutionRows = (substitutions.data ?? []) as {
    id: string;
    offer_id: string;
  }[];
  const offerIds = [...new Set(substitutionRows.map((row) => row.offer_id))];
  const offers = offerIds.length
    ? await supabase
        .from("shift_offers")
        .select(offerColumns)
        .in("id", offerIds)
    : { data: [], error: null };
  const offerById = new Map(
    ((offers.data ?? []) as OfferRow[]).map((offer) => [offer.id, offer]),
  );

  const pending: CoverageItem[] = [];
  const confirmed =
    (confirmedExternal.count ?? 0) + (confirmedMural.count ?? 0);
  for (const row of substitutionRows) {
    const offer = offerById.get(row.offer_id);
    if (!offer || Date.parse(offer.starts_at) <= now.valueOf()) continue;
    const name = groupName.get(offer.group_id) ?? "Grupo";
    pending.push({
      key: `mural:${row.id}`,
      source: "mural",
      title: title(offer),
      groupName: name,
      startsAt: offer.starts_at,
      endsAt: offer.ends_at,
      href: `/plantoes/${offer.id}`,
    });
  }
  for (const row of (external.data ?? []) as {
    id: string;
    group_id: string;
    location: string;
    sector: string;
    starts_at: string;
    ends_at: string;
  }[]) {
    const name = groupName.get(row.group_id) ?? "Grupo";
    pending.push({
      key: `registered:${row.id}`,
      source: "registered",
      title: [row.sector, row.location].filter(Boolean).join(" · "),
      groupName: name,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      href: `/acordos/registrados/${row.id}`,
    });
  }

  return {
    groups,
    pending: sortCoverage(pending),
    open: ((open.data ?? []) as OfferRow[]).map((offer) => {
      const name = groupName.get(offer.group_id) ?? "Grupo";
      return {
        key: `offer:${offer.id}`,
        source: "mural",
        title: title(offer),
        groupName: name,
        startsAt: offer.starts_at,
        endsAt: offer.ends_at,
        href: `/plantoes/${offer.id}`,
        offerStatus: offer.status,
      };
    }),
    confirmed,
    failed: Boolean(
      membershipError ||
      substitutions.error ||
      external.error ||
      open.error ||
      confirmedExternal.error ||
      agreements.error ||
      confirmedMural.error ||
      offers.error,
    ),
  };
}
