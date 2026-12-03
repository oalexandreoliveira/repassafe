"use client";

import { CalendarClock } from "lucide-react";
import { useEffect } from "react";
import { reportClientError } from "@/components/client-error-reporter";
import { AppScreen, TopBar } from "@/components/ui/app-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function AgendaError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => reportClientError(error), [error]);
  return (
    <AppScreen header={<TopBar title="Agenda" backHref="/agenda" />}>
      <EmptyState
        icon={CalendarClock}
        title="Não foi possível concluir"
        action={
          <Button type="button" block onClick={reset}>
            Tentar de novo
          </Button>
        }
      >
        Suas anotações salvas continuam guardadas. Atualize a agenda e tente
        novamente.
      </EmptyState>
    </AppScreen>
  );
}
