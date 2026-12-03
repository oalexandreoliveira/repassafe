"use client";

import { Download, ExternalLink } from "lucide-react";
import { useActionState, useState } from "react";
import { AppScreen, TopBar } from "@/components/ui/app-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { CheckboxField, TextAreaField } from "@/components/ui/field";
import { InfoBanner } from "@/components/ui/info-banner";
import {
  blockerCopy,
  CLOSURE_REASON_MAX,
  exportFileName,
  type ClosureState,
  type ClosureStatus,
} from "@/features/privacy/closure";
import { formatDateTime } from "@/features/shifts/schemas";
import { PATIENT_DATA_NOTICE } from "@/features/shifts/copy";
import styles from "./privacy-data.module.css";

type ExportState = "idle" | "loading" | "done" | "error";

/** Gera a cópia no servidor e entrega o arquivo sem sair da página. */
function ExportButton({ endpoint }: { endpoint: string }) {
  const [state, setState] = useState<ExportState>("idle");
  const [message, setMessage] = useState("");
  async function download() {
    setState("loading");
    setMessage("");
    try {
      const response = await fetch(endpoint, { method: "POST" });
      const json = response.headers
        .get("content-type")
        ?.startsWith("application/json");
      if (!response.ok || !json) {
        setState("error");
        setMessage(
          response.status === 429
            ? "Você já baixou seus dados várias vezes na última hora. Tente mais tarde."
            : response.status === 401
              ? "Sua sessão terminou. Entre de novo para baixar seus dados."
              : "Não foi possível gerar a cópia agora. Tente novamente.",
        );
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = exportFileName(new Date());
      link.click();
      URL.revokeObjectURL(url);
      setState("done");
      setMessage("Arquivo gerado. Confira a pasta de downloads.");
    } catch {
      setState("error");
      setMessage("Sem conexão. Tente novamente.");
    }
  }
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        block
        loading={state === "loading"}
        icon={<Download size={18} aria-hidden="true" />}
        onClick={download}
      >
        Baixar meus dados
      </Button>
      <p
        className={state === "error" ? styles.error : styles.status}
        role={state === "error" ? "alert" : "status"}
      >
        {message}
      </p>
    </>
  );
}

/** Direitos do titular: cópia dos dados e pedido de encerramento da conta. */
export function PrivacyDataScreen({
  status,
  closed,
  action,
  exportEndpoint = "/perfil/dados/exportar",
}: {
  status: ClosureStatus;
  /** A conta já foi encerrada (sessão ainda válida). */
  closed: boolean;
  action: (state: ClosureState, formData: FormData) => Promise<ClosureState>;
  exportEndpoint?: string;
}) {
  const [state, submit] = useActionState(action, {});
  const request = status.request;
  const blocked = status.blockers.length > 0;

  return (
    <AppScreen header={<TopBar title="Seus dados" backHref="/perfil" />}>
      <p className={styles.intro}>
        Baixe uma cópia dos seus dados ou peça o encerramento da conta. Para
        correção, esclarecimentos ou outros pedidos de privacidade, use o
        suporte.
      </p>

      {closed ? (
        <InfoBanner variant="neutral" role="status">
          Sua conta foi encerrada. Para dúvidas, abra uma solicitação no
          suporte.
        </InfoBanner>
      ) : (
        <>
          <section className={styles.section} aria-labelledby="privacy-export">
            <h2 id="privacy-export" className={styles.title}>
              Baixar meus dados
            </h2>
            <p className={styles.text}>
              Arquivo JSON com conta, cadastro, vínculos, ofertas, candidaturas,
              repasses, acordos, agenda, notificações, pedidos de suporte e o
              registro das suas ações. A foto do cadastro não vai no arquivo.
            </p>
            <ExportButton endpoint={exportEndpoint} />
            <p className={styles.help}>
              Guarde o arquivo em local seguro: ele pode conter CPF, contatos e
              valores.
            </p>
          </section>

          <section className={styles.section} aria-labelledby="privacy-close">
            <h2 id="privacy-close" className={styles.title}>
              Encerrar a conta
            </h2>
            {state.message ? (
              <InfoBanner
                variant={state.status === "error" ? "warning" : "info"}
                role={state.status === "error" ? "alert" : "status"}
              >
                {state.message}
              </InfoBanner>
            ) : null}

            {request ? (
              <>
                <InfoBanner variant="info">
                  Pedido registrado em {formatDateTime(request.requested_at)}. A
                  equipe conclui o encerramento e envia a confirmação para o seu
                  e-mail. Até lá, sua conta continua ativa.
                </InfoBanner>
                <form action={submit}>
                  <input type="hidden" name="intent" value="cancel" />
                  <ConfirmSubmit
                    question="Cancelar o pedido de encerramento? Sua conta continua ativa."
                    confirmLabel="Cancelar pedido"
                    keepLabel="Manter pedido"
                  >
                    Cancelar pedido de encerramento
                  </ConfirmSubmit>
                </form>
              </>
            ) : (
              <>
                <dl className={styles.effects}>
                  <div>
                    <dt>Apagamos</dt>
                    <dd>
                      Anotações e lembretes da agenda, link de calendário,
                      preferências de avisos, rascunho do cadastro e foto.
                    </dd>
                  </div>
                  <div>
                    <dt>Encerramos</dt>
                    <dd>
                      Seus vínculos com grupos e os convites que você criou. O
                      acesso à conta é bloqueado.
                    </dd>
                  </div>
                  <div>
                    <dt>Conservamos como evidência</dt>
                    <dd>
                      Ofertas, candidaturas, repasses, acordos, pagamentos
                      informados, avaliações, ocorrências, envios do cadastro,
                      aceites dos termos, pedidos de suporte e registros de
                      auditoria, pelo tempo necessário para cumprir obrigações e
                      defender direitos. Quem participou de um acordo com você
                      continua vendo seu nome e CRM nele.
                    </dd>
                  </div>
                </dl>

                {blocked ? (
                  <>
                    <InfoBanner variant="warning">
                      Antes de pedir o encerramento, resolva estas pendências
                      com outras pessoas.
                    </InfoBanner>
                    <ul className={styles.blockers}>
                      {status.blockers.map((blocker, index) => {
                        const copy = blockerCopy[blocker.kind];
                        return (
                          <li
                            key={`${blocker.kind}-${blocker.href ?? index}`}
                            className={styles.blocker}
                          >
                            <p className={styles.blockerTitle}>
                              {copy.title}
                              {blocker.starts_at
                                ? ` · ${formatDateTime(blocker.starts_at)}`
                                : ""}
                            </p>
                            <p className={styles.help}>{copy.action}</p>
                            {blocker.href ? (
                              <ButtonLink
                                href={blocker.href}
                                aria-label={`Abrir: ${copy.title}`}
                                variant="ghost"
                                icon={
                                  <ExternalLink size={16} aria-hidden="true" />
                                }
                              >
                                Abrir
                              </ButtonLink>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                ) : (
                  <form action={submit} className={styles.form} noValidate>
                    <TextAreaField
                      name="reason"
                      label="Motivo (opcional)"
                      hint={`Ajuda a melhorar o serviço. ${PATIENT_DATA_NOTICE}`}
                      maxLength={CLOSURE_REASON_MAX}
                      error={state.fieldErrors?.reason}
                    />
                    <CheckboxField
                      name="confirm"
                      label="Entendo que o acesso será bloqueado e que os registros conservados continuam guardados como evidência."
                      error={state.fieldErrors?.confirm}
                    />
                    <ConfirmSubmit
                      variant="secondary"
                      question="Enviar o pedido de encerramento da conta?"
                      confirmLabel="Enviar pedido"
                      keepLabel="Voltar"
                    >
                      Pedir encerramento da conta
                    </ConfirmSubmit>
                  </form>
                )}
              </>
            )}
          </section>
        </>
      )}

      <ButtonLink href="/suporte" variant="ghost" block>
        Abrir solicitação de privacidade
      </ButtonLink>
    </AppScreen>
  );
}
