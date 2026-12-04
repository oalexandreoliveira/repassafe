import { GroupsScreen } from "@/components/screens/groups";
import type { GroupRequestContext } from "@/features/groups/requests";
import { groupIdentity, groupViewer, readGroupOverview } from "@/lib/groups";
import { cancelGroupRequestAction } from "./pedir/actions";

export default async function GroupsPage({
  searchParams,
}: {
  searchParams: Promise<{ saiu?: string; pedido?: string }>;
}) {
  const { saiu, pedido } = await searchParams;
  const identity = await groupIdentity();
  const [overview, viewer, requests] = await Promise.all([
    readGroupOverview(identity),
    groupViewer(identity),
    identity.supabase.rpc("group_request_context"),
  ]);
  return (
    <GroupsScreen
      overview={overview}
      {...viewer}
      left={saiu === "1"}
      requests={
        requests.error ? undefined : (requests.data as GroupRequestContext)
      }
      requestNotice={pedido}
      cancelRequestAction={cancelGroupRequestAction}
    />
  );
}
