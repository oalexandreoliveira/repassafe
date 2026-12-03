import type { Metadata } from "next";
import { AgendaFeed, type FeedStatus } from "@/components/screens/agenda-feed";
import { requireAgendaUser } from "@/lib/agenda";
import { agendaFeedAction } from "./actions";

export const metadata: Metadata = {
  title: "Sincronizar calendário",
  robots: { index: false, follow: false },
};

/** Agenda sincronizada: link de calendário assinável e revogável. */
export default async function AgendaFeedPage() {
  const identity = await requireAgendaUser();
  const { data } = await identity.supabase.rpc("agenda_feed_status");
  const row = (
    data as { created_at: string; last_accessed_at: string | null }[] | null
  )?.[0];
  const status: FeedStatus = row
    ? { createdAt: row.created_at, lastAccessedAt: row.last_accessed_at }
    : null;
  return <AgendaFeed status={status} action={agendaFeedAction} />;
}
