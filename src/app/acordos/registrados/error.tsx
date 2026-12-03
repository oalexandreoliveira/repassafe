"use client";
import { useEffect } from "react";
import { reportClientError } from "@/components/client-error-reporter";

export default function AgreementError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => reportClientError(error), [error]);
  return (
    <section>
      <h1>Não foi possível carregar os acordos</h1>
      <p role="alert">
        Tente novamente em instantes. Seus registros enviados permanecem
        preservados.
      </p>
      <button className="button button-primary" onClick={reset}>
        Tentar novamente
      </button>
    </section>
  );
}
