import { AdminActionForm } from "@/components/admin-action-form";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { formatDateTime } from "@/features/shifts/schemas";
import { redirect } from "next/navigation";
import { requireAdminIdentity } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
type Request = {
  id: string;
  contact_email: string;
  message: string;
  category: string;
  response: string | null;
  state: string;
};
type ClosureRequest = {
  id: string;
  state: "requested" | "completed";
  reason: string | null;
  requested_at: string;
  completed_at: string | null;
  display_name: string | null;
  email: string;
  blockers: number;
};

function ClosureQueue({ requests }: { requests: ClosureRequest[] }) {
  return (
    <section className="registration-section" aria-labelledby="closure-queue">
      <h2 id="closure-queue">Pedidos de encerramento de conta</h2>
      <p>
        O titular só consegue pedir sem pendências com outras pessoas; o
        encerramento confere de novo. Concluir apaga agenda, preferências, link
        de calendário, rascunho do cadastro e foto, encerra vínculos e convites,
        bloqueia o login e envia a confirmação por e-mail. Acordos, avaliações,
        ocorrências, envios do cadastro e auditoria ficam conservados.
      </p>
      {requests.length ? (
        requests.map((request) => (
          <article key={request.id} className="form-stack">
            <h3>
              {request.display_name ?? request.email} —{" "}
              {request.state === "requested" ? "Aguardando" : "Concluído"}
            </h3>
            <p>Protocolo: {request.id}</p>
            <p>Contato: {request.email}</p>
            <p>Pedido em {formatDateTime(request.requested_at)}</p>
            {request.completed_at ? (
              <p>Concluído em {formatDateTime(request.completed_at)}</p>
            ) : null}
            {request.reason ? <p>Motivo: {request.reason}</p> : null}
            {request.state === "requested" && request.blockers > 0 ? (
              <p role="status">
                Pendências atuais: {request.blockers}. O encerramento só é feito
                sem pendências; o titular as vê em Seus dados.
              </p>
            ) : null}
            <AdminActionForm
              actionName="closeAccountAction"
              className="form-stack"
            >
              <input type="hidden" name="id" value={request.id} />
              <ConfirmSubmit
                variant={request.state === "requested" ? "secondary" : "ghost"}
                question={
                  request.state === "requested"
                    ? "Encerrar esta conta? O acesso é bloqueado e os dados de uso do app são apagados."
                    : "Repetir o bloqueio do acesso e a remoção da foto?"
                }
                confirmLabel={
                  request.state === "requested"
                    ? "Encerrar conta"
                    : "Repetir bloqueio"
                }
                keepLabel="Voltar"
              >
                {request.state === "requested"
                  ? "Encerrar conta"
                  : "Repetir bloqueio do acesso"}
              </ConfirmSubmit>
            </AdminActionForm>
          </article>
        ))
      ) : (
        <p>Nenhum pedido de encerramento.</p>
      )}
    </section>
  );
}

export default async function AdminSupportPage() {
  try {
    await requireAdminIdentity();
  } catch {
    redirect("/mfa");
  }
  const admin = createAdminClient();
  const [{ data, error }, closures] = await Promise.all([
    admin.rpc("support_list", { target_user: null }),
    admin.rpc("account_closure_queue"),
  ]);
  if (error || closures.error)
    throw new Error("Não foi possível carregar a fila.");
  return (
    <main className="admin-content">
      <h1>Solicitações de suporte</h1>
      <p>
        Responda pelo canal do titular. Pedidos sem conta exigem contato
        operacional pelo e-mail informado.
      </p>
      <ClosureQueue requests={(closures.data ?? []) as ClosureRequest[]} />
      {data?.length ? (
        (data as Request[]).map((request) => (
          <section className="registration-section" key={request.id}>
            <h2>
              {request.category === "privacy"
                ? "Privacidade"
                : request.category === "crm_review"
                  ? "Revisão de CRM"
                  : "Suporte"}{" "}
              — {request.state === "open" ? "Aberto" : "Respondido"}
            </h2>
            <p>Protocolo: {request.id}</p>
            <p>Contato: {request.contact_email}</p>
            <p>{request.message}</p>
            <AdminActionForm
              actionName="answerSupportAction"
              className="form-stack"
            >
              <input type="hidden" name="id" value={request.id} />
              <label>
                Resposta
                <textarea
                  name="response"
                  defaultValue={request.response ?? ""}
                  minLength={3}
                  maxLength={4000}
                  required
                />
              </label>
              <button className="button button-primary">
                Registrar resposta
              </button>
            </AdminActionForm>
          </section>
        ))
      ) : (
        <p>Nenhuma solicitação aberta.</p>
      )}
    </main>
  );
}
