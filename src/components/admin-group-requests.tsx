import { AdminActionForm } from "@/components/admin-action-form";
import { profileStatusLabel } from "@/features/admin/labels";
import {
  groupRequestStatusPresentation,
  type GroupRequestStatus,
} from "@/features/groups/requests";
import { formatDateTime } from "@/features/shifts/schemas";

/** Item de public.group_request_queue(). */
export type GroupRequestQueueItem = {
  id: string;
  status: GroupRequestStatus;
  institution_name: string;
  city: string;
  uf: string;
  group_name: string;
  requester_function: string;
  institutional_contact: string;
  requires_approval: boolean;
  notes: string | null;
  requested_at: string;
  decided_at: string | null;
  decision_reason: string | null;
  group_id: string | null;
  requester: {
    id: string;
    display_name: string;
    role: string;
    status: string;
    crm_number: string | null;
    crm_state: string | null;
    email: string | null;
    eligible: boolean;
  };
};

function requesterSummary(item: GroupRequestQueueItem) {
  const { requester } = item;
  const practice =
    requester.role === "doctor"
      ? `Médico · CRM ${requester.crm_number ?? "—"}/${requester.crm_state ?? "—"}`
      : "Aprovador sem atuação médica";
  return `${requester.display_name} · ${practice}`;
}

/**
 * Pedidos de grupo institucional. A equipe confirma a função de quem pediu com a
 * instituição antes de aprovar; a aprovação cria o grupo e o vínculo de aprovador.
 */
export function GroupRequestQueue({
  items,
  institutions,
}: {
  items: GroupRequestQueueItem[];
  institutions: { id: string; name: string }[];
}) {
  const open = items.filter((item) => item.status === "requested");
  const recent = items.filter((item) => item.status !== "requested");
  return (
    <section className="admin-section" aria-labelledby="group-requests">
      <h2 id="group-requests">
        Pedidos de grupo institucional ({open.length})
      </h2>
      <p className="form-help">
        Confirme a função de quem pediu com a instituição, pelo contato
        informado ou por um canal oficial, antes de aprovar. A aprovação cria o
        grupo, a instituição quando ela ainda não existe e o vínculo de
        aprovador de quem pediu. Quem pediu é avisado no app e por e-mail.
      </p>
      {open.length === 0 ? <p>Nenhum pedido em análise.</p> : null}
      <div className="admin-list">
        {open.map((item) => {
          const match = institutions.find(
            (institution) =>
              institution.name.toLocaleLowerCase("pt-BR") ===
              item.institution_name.toLocaleLowerCase("pt-BR"),
          );
          return (
            <details className="admin-record" key={item.id} open>
              <summary>
                <h3>
                  {item.group_name} · {item.institution_name}
                </h3>
                <p>
                  {item.city}/{item.uf} · pedido em{" "}
                  {formatDateTime(item.requested_at)}
                </p>
              </summary>
              <div className="record-detail">
                <div className="registration-data-group">
                  <dl>
                    <div>
                      <dt>Quem pediu</dt>
                      <dd>
                        {requesterSummary(item)}
                        {item.requester.email
                          ? ` · ${item.requester.email}`
                          : ""}
                      </dd>
                    </div>
                    <div>
                      <dt>Cadastro</dt>
                      <dd>
                        {profileStatusLabel[item.requester.status] ??
                          item.requester.status}
                        {item.requester.eligible
                          ? ""
                          : " · não está aprovado e vigente; a aprovação será recusada"}
                      </dd>
                    </div>
                    <div>
                      <dt>Função declarada</dt>
                      <dd>{item.requester_function}</dd>
                    </div>
                    <div>
                      <dt>Contato da instituição</dt>
                      <dd>{item.institutional_contact}</dd>
                    </div>
                    <div>
                      <dt>Aprovação da coordenação</dt>
                      <dd>
                        {item.requires_approval ? "Pedida" : "Dispensada"}
                      </dd>
                    </div>
                    {item.notes ? (
                      <div>
                        <dt>Observações</dt>
                        <dd>{item.notes}</dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
                <AdminActionForm
                  actionName="approveGroupRequestAction"
                  className="form-stack compact-form"
                >
                  <input type="hidden" name="id" value={item.id} />
                  <label>
                    Instituição
                    <select
                      name="institutionId"
                      defaultValue={match?.id ?? "new"}
                    >
                      <option value="new">Criar nova instituição</option>
                      {institutions.map((institution) => (
                        <option key={institution.id} value={institution.id}>
                          {institution.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Nome da nova instituição
                    <input
                      name="institutionName"
                      defaultValue={item.institution_name}
                      maxLength={120}
                    />
                  </label>
                  <p className="form-help">
                    Usado só com “Criar nova instituição”. Inclua a cidade
                    quando houver homônimos.
                  </p>
                  <label>
                    Nome do grupo
                    <input
                      name="groupName"
                      defaultValue={item.group_name}
                      minLength={3}
                      maxLength={80}
                      required
                    />
                  </label>
                  <label>
                    Aprovação institucional
                    <select
                      name="requiresApproval"
                      defaultValue={String(item.requires_approval)}
                    >
                      <option value="true">Obrigatória</option>
                      <option value="false">Dispensada</option>
                    </select>
                  </label>
                  <button
                    className="button button-primary"
                    disabled={!item.requester.eligible}
                  >
                    Aprovar e criar grupo
                  </button>
                </AdminActionForm>
                <AdminActionForm
                  actionName="rejectGroupRequestAction"
                  className="form-stack compact-form"
                >
                  <input type="hidden" name="id" value={item.id} />
                  <label>
                    Motivo da recusa (enviado a quem pediu)
                    <textarea
                      name="reason"
                      minLength={10}
                      maxLength={500}
                      rows={3}
                      required
                    />
                  </label>
                  <button className="button button-secondary">
                    Recusar pedido
                  </button>
                </AdminActionForm>
              </div>
            </details>
          );
        })}
      </div>
      {recent.length ? (
        <>
          <h3>Decididos nos últimos 30 dias</h3>
          <ul>
            {recent.map((item) => (
              <li key={item.id}>
                {groupRequestStatusPresentation[item.status].label} ·{" "}
                {item.group_name} · {item.institution_name} ·{" "}
                {item.requester.display_name}
                {item.decision_reason
                  ? ` · Motivo: ${item.decision_reason}`
                  : ""}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
