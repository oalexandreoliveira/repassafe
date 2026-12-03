import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CoverageScreen } from "@/components/screens/coverage";
import { getVerifiedIdentity } from "@/lib/auth/session";
import { loadCoverage } from "@/lib/coverage";

export const metadata: Metadata = {
  title: "Cobertura dos grupos",
  robots: { index: false, follow: false },
};

/** Painel de cobertura: só para quem é aprovador ativo em algum grupo. */
export default async function CoveragePage() {
  const identity = await getVerifiedIdentity();
  if (!identity) redirect("/entrar");
  const now = new Date();
  const coverage = await loadCoverage(identity.supabase, identity.userId, now);
  if (!coverage.groups.length && !coverage.failed) redirect("/painel");
  return <CoverageScreen coverage={coverage} now={now} />;
}
