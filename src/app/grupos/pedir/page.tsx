import type { Metadata } from "next";
import { GroupRequestScreen } from "@/components/screens/group-request";
import type { GroupRequestContext } from "@/features/groups/requests";
import { groupIdentity } from "@/lib/groups";
import { groupRequestAction } from "./actions";

export const metadata: Metadata = {
  title: "Pedir grupo institucional",
  robots: { index: false, follow: false },
};

export default async function GroupRequestPage() {
  const identity = await groupIdentity();
  const { data, error } = await identity.supabase.rpc("group_request_context");
  if (error) throw new Error("Não foi possível carregar seus pedidos.");
  const context = data as GroupRequestContext;
  return (
    <GroupRequestScreen
      eligible={context.eligible}
      action={groupRequestAction}
    />
  );
}
