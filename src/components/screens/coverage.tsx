import { CircleAlert, ShieldCheck } from "lucide-react";
import { AppScreen, TopBar } from "@/components/ui/app-shell";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { InfoBanner } from "@/components/ui/info-banner";
import { ShiftCard } from "@/components/ui/shift-card";
import {
  COVERAGE_DAYS,
  isUrgent,
  startsInLabel,
  type Coverage,
  type CoverageItem,
} from "@/features/coverage/model";
import { formatHourRangeShort, formatShiftDay } from "@/features/shifts/format";
import {
  offerPresentation,
  substitutionPresentation,
} from "@/features/shifts/presentation";
import styles from "./coverage.module.css";

const sourceLabels = {
  mural: "Repasse do mural",
  registered: "Acordo registrado",
} as const;

function Meta({ item, now }: { item: CoverageItem; now: Date }) {
  const urgent = isUrgent(item.startsAt, now);
  return (
    <span className={urgent ? styles.urgent : undefined}>
      {urgent ? <CircleAlert size={14} aria-hidden="true" /> : null}
      {startsInLabel(item.startsAt, now)}
    </span>
  );
}

/** Cobertura dos grupos em que a pessoa é aprovadora. */
export function CoverageScreen({
  coverage,
  now,
}: {
  coverage: Coverage;
  now: Date;
}) {
  const groupNames = coverage.groups.map((group) => group.name).join(", ");
  return (
    <AppScreen
      header={<TopBar title="Cobertura dos grupos" backHref="/painel" />}
    >
      <p className={styles.intro}>
        {coverage.groups.length === 1 ? "Grupo" : "Grupos"} em que você é
        aprovador: {groupNames}.
      </p>
      {coverage.failed ? (
        <InfoBanner variant="warning" role="alert">
          Não foi possível carregar tudo. A lista abaixo pode estar incompleta;
          atualize a página.
        </InfoBanner>
      ) : null}

      <section className={styles.section} aria-labelledby="coverage-pending">
        <h2 id="coverage-pending" className={styles.title}>
          Aguardando sua decisão ({coverage.pending.length})
        </h2>
        {coverage.pending.length ? (
          <>
            <p className={styles.help}>
              Repasses do mural precisam de decisão antes do início do plantão;
              sem ela, se encerram sem confirmação e as partes são avisadas.
              Acordos registrados seguem aguardando a sua decisão.
            </p>
            <ul className={styles.list}>
              {coverage.pending.map((item) => (
                <li key={item.key}>
                  <ShiftCard
                    status={substitutionPresentation(
                      "pending_institutional_approval",
                    )}
                    group={sourceLabels[item.source]}
                    title={item.title}
                    date={formatShiftDay(item.startsAt)}
                    time={formatHourRangeShort(item.startsAt, item.endsAt)}
                    meta={<Meta item={item} now={now} />}
                    href={item.href}
                  />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <EmptyState icon={ShieldCheck} title="Nenhuma decisão pendente">
            Quando um repasse dos seus grupos precisar de aprovação, ele aparece
            aqui e na central de notificações.
          </EmptyState>
        )}
      </section>

      <section className={styles.section} aria-labelledby="coverage-open">
        <h2 id="coverage-open" className={styles.title}>
          Sem substituto nos próximos {COVERAGE_DAYS} dias (
          {coverage.open.length})
        </h2>
        {coverage.open.length ? (
          <ul className={styles.list}>
            {coverage.open.map((item) => (
              <li key={item.key}>
                <ShiftCard
                  status={offerPresentation({
                    offerStatus: item.offerStatus ?? "open_normal",
                    view: "mural",
                  })}
                  group={item.groupName}
                  title={item.title}
                  date={formatShiftDay(item.startsAt)}
                  time={formatHourRangeShort(item.startsAt, item.endsAt)}
                  meta={<Meta item={item} now={now} />}
                  href={item.href}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.help}>
            Nenhum plantão dos seus grupos está aberto para substituição nos
            próximos {COVERAGE_DAYS} dias.
          </p>
        )}
      </section>

      <section className={styles.section} aria-labelledby="coverage-confirmed">
        <h2 id="coverage-confirmed" className={styles.title}>
          Repasses confirmados nos próximos {COVERAGE_DAYS} dias
        </h2>
        <p className={styles.count}>{coverage.confirmed}</p>
        <p className={styles.help}>
          Inclui repasses do mural e acordos registrados dos seus grupos.
        </p>
        <div className={styles.actions}>
          <ButtonLink href="/plantoes" variant="secondary" block>
            Abrir central de repasses
          </ButtonLink>
          <ButtonLink href="/acordos/registrados" variant="ghost" block>
            Ver acordos registrados
          </ButtonLink>
        </div>
      </section>
    </AppScreen>
  );
}
