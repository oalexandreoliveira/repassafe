"use client";

import { CalendarSync, Copy, ExternalLink } from "lucide-react";
import { useActionState, useState } from "react";
import type { FeedState } from "@/app/agenda/sincronizar/actions";
import { AppScreen, TopBar } from "@/components/ui/app-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { TextField } from "@/components/ui/field";
import { InfoBanner } from "@/components/ui/info-banner";
import { KeyValueList } from "@/components/ui/key-value-list";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDateTime } from "@/features/shifts/schemas";
import styles from "./agenda-feed.module.css";

export type FeedStatus = {
  createdAt: string;
  lastAccessedAt: string | null;
} | null;

function CopyAddress({ value }: { value: string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Endereço copiado.");
    } catch {
      setStatus("Não foi possível copiar. Selecione o endereço e copie.");
    }
  }
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        block
        icon={<Copy size={18} aria-hidden="true" />}
        onClick={copy}
      >
        Copiar endereço
      </Button>
      <p className={styles.status} role="status">
        {status}
      </p>
    </>
  );
}

/** Agenda sincronizada: gerar, assinar, trocar e desativar o link de calendário. */
export function AgendaFeed({
  status,
  action,
  initialState = {},
}: {
  status: FeedStatus;
  action: (state: FeedState, formData: FormData) => Promise<FeedState>;
  /** Só para as prévias de /dev/telas. */
  initialState?: FeedState;
}) {
  const [state, submit] = useActionState(action, initialState);
  const links = state.links;
  const active = links ? true : state.revoked ? false : Boolean(status);

  return (
    <AppScreen
      header={<TopBar title="Sincronizar calendário" backHref="/agenda" />}
    >
      <p className={styles.intro}>
        Assine um link no Google Agenda, no calendário do iPhone ou no Outlook.
        Seus plantões entram sozinhos e acompanham as mudanças da agenda.
      </p>

      {state.error ? (
        <InfoBanner variant="warning" role="alert">
          {state.error}
        </InfoBanner>
      ) : null}

      {links ? (
        <section className={styles.section} aria-labelledby="feed-new">
          <h2 id="feed-new" className={styles.title}>
            Link gerado
          </h2>
          <InfoBanner role="status">
            O endereço aparece só agora. Abra no calendário ou copie antes de
            sair desta tela.
          </InfoBanner>
          <ButtonLink
            href={links.webcal}
            block
            icon={<CalendarSync size={18} aria-hidden="true" />}
          >
            Abrir no calendário do aparelho
          </ButtonLink>
          <ButtonLink
            href={links.google}
            variant="secondary"
            block
            target="_blank"
            rel="noopener noreferrer"
            icon={<ExternalLink size={18} aria-hidden="true" />}
          >
            Adicionar ao Google Agenda
          </ButtonLink>
          <TextField
            name="feedAddress"
            label="Endereço do calendário"
            value={links.https}
            readOnly
            hint="No Outlook ou em outro calendário, use a opção de assinar por endereço (URL)."
            onFocus={(event) => event.currentTarget.select()}
          />
          <CopyAddress value={links.https} />
        </section>
      ) : null}

      {active && !links && status ? (
        <section className={styles.section} aria-labelledby="feed-active">
          <h2 id="feed-active" className={styles.title}>
            Link ativo
          </h2>
          <KeyValueList
            items={[
              {
                label: "Gerado em",
                value: formatDateTime(status.createdAt),
              },
              {
                label: "Última leitura pelo calendário",
                value: status.lastAccessedAt
                  ? formatDateTime(status.lastAccessedAt)
                  : "Ainda não lido",
              },
            ]}
          />
          <p className={styles.help}>
            Por segurança, o endereço não fica salvo no app. Para assinar em
            outro aparelho, gere um novo link; o atual deixa de funcionar.
          </p>
        </section>
      ) : null}

      <div className={styles.actions}>
        {active ? (
          <>
            <form action={submit}>
              <input type="hidden" name="intent" value="issue" />
              <ConfirmSubmit
                variant="secondary"
                question="Gerar um novo link? O atual deixa de funcionar nos calendários que o assinaram."
                confirmLabel="Sim, gerar novo link"
                keepLabel="Manter o link atual"
              >
                Gerar novo link
              </ConfirmSubmit>
            </form>
            <form action={submit}>
              <input type="hidden" name="intent" value="revoke" />
              <ConfirmSubmit
                question="Desativar o link? Seus plantões saem dos calendários que o assinaram na próxima atualização."
                confirmLabel="Sim, desativar"
                keepLabel="Manter ativo"
              >
                Desativar link
              </ConfirmSubmit>
            </form>
          </>
        ) : (
          <form action={submit}>
            <input type="hidden" name="intent" value="issue" />
            <SubmitButton
              block
              pendingLabel="Gerando link…"
              icon={<CalendarSync size={18} aria-hidden="true" />}
            >
              Gerar link do calendário
            </SubmitButton>
          </form>
        )}
      </div>

      <InfoBanner variant="warning">
        Quem tiver o link vê seus plantões. Não compartilhe. Se o link vazar,
        gere um novo ou desative.
      </InfoBanner>

      <section className={styles.section} aria-labelledby="feed-content">
        <h2 id="feed-content" className={styles.title}>
          O que vai para o calendário
        </h2>
        <ul className={styles.list}>
          <li>
            Plantões dos últimos 30 dias e dos próximos 13 meses: anotações,
            repasses assumidos e repassados, com setor, local e horário.
          </li>
          <li>
            Não vão valores, nomes de colegas, observações nem pagamentos.
          </li>
          <li>
            O calendário busca atualizações por conta própria, em geral a cada
            poucas horas; o Google pode levar até um dia. Depois disso, o
            conteúdo segue as regras do serviço de calendário.
          </li>
        </ul>
      </section>
    </AppScreen>
  );
}
