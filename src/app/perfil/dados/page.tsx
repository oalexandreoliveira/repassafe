import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PrivacyDataScreen } from "@/components/screens/privacy-data";
import type { ClosureStatus } from "@/features/privacy/closure";
import { getVerifiedIdentity } from "@/lib/auth/session";
import { accountClosureAction } from "./actions";

export const metadata: Metadata = {
  title: "Seus dados",
  robots: { index: false, follow: false },
};

/**
 * Direitos do titular em autoatendimento. Não exige perfil aprovado: quem só
 * começou o cadastro também baixa os dados e pede o encerramento.
 */
export default async function PrivacyDataPage() {
  const identity = await getVerifiedIdentity();
  if (!identity) redirect("/entrar");
  const [{ data, error }, { data: profile }] = await Promise.all([
    identity.supabase.rpc("account_closure_status"),
    identity.supabase
      .from("profiles")
      .select("status")
      .eq("id", identity.userId)
      .maybeSingle(),
  ]);
  if (error) throw new Error("Não foi possível carregar a situação da conta.");
  const status = data as ClosureStatus;
  return (
    <PrivacyDataScreen
      status={{ request: status.request, blockers: status.blockers ?? [] }}
      closed={profile?.status === "closed"}
      action={accountClosureAction}
    />
  );
}
