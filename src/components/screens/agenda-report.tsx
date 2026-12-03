import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
} from "lucide-react";
import { AppScreen, TopBar } from "@/components/ui/app-shell";
import { buttonClassName } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconLink } from "@/components/ui/icon-button";
import { InfoBanner } from "@/components/ui/info-banner";
import { KeyValueList } from "@/components/ui/key-value-list";
import { monthName } from "@/features/agenda/model";
import type { AgendaYearReport, ReportTotals } from "@/features/agenda/report";
import { PAYMENT_NOTICE } from "@/features/shifts/copy";
import { formatCurrency } from "@/features/shifts/schemas";
import agendaStyles from "./agenda.module.css";
import styles from "./agenda-report.module.css";

const lines: [keyof ReportTotals, string][] = [
  ["received", "Recebido"],
  ["receivable", "A receber"],
  ["overdue", "Vencido sem confirmação"],
  ["payable", "A pagar"],
  ["paid", "Pago"],
];

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);
const yearHref = (year: number) => `/agenda/relatorio?ano=${year}`;

/** Relatório anual de pagamentos da agenda, com planilha para o contador. */
export function AgendaReportScreen({
  report,
  failed,
  currentYear,
}: {
  report: AgendaYearReport;
  failed: boolean;
  /** Limita a navegação: de 2020 ao ano seguinte ao atual. */
  currentYear: number;
}) {
  const { year, totals } = report;
  const months = report.months.filter((month) => month.totals.count);
  return (
    <AppScreen
      header={<TopBar title="Relatório de pagamentos" backHref="/agenda" />}
    >
      <div className={agendaStyles.monthNav}>
        {year > 2020 ? (
          <IconLink
            href={yearHref(year - 1)}
            label="Ano anterior"
            icon={<ChevronLeft size={20} />}
            className={agendaStyles.monthButton}
          />
        ) : (
          <span className={styles.navSpacer} aria-hidden="true" />
        )}
        <h2 className={agendaStyles.monthTitle} aria-live="polite">
          {year}
        </h2>
        {year < currentYear + 1 ? (
          <IconLink
            href={yearHref(year + 1)}
            label="Próximo ano"
            icon={<ChevronRight size={20} />}
            className={agendaStyles.monthButton}
          />
        ) : (
          <span className={styles.navSpacer} aria-hidden="true" />
        )}
      </div>
      <p className={styles.intro}>
        Pagamentos da sua agenda com data-limite em {year}, pelo mês do
        vencimento: anotações pessoais, repasses do mural e acordos registrados.
      </p>

      {failed ? (
        <InfoBanner variant="warning" role="alert">
          Não foi possível carregar toda a agenda. Os valores abaixo podem estar
          incompletos. Atualize a página antes de baixar a planilha.
        </InfoBanner>
      ) : null}

      {totals.count ? (
        <>
          <section className={styles.section} aria-labelledby="report-year">
            <h2 id="report-year" className={styles.title}>
              Total do ano
            </h2>
            <KeyValueList
              items={lines.map(([key, label]) => ({
                label,
                value: formatCurrency(totals[key]),
              }))}
            />
            {totals.withoutValue ? (
              <p className={styles.help}>
                {totals.withoutValue === 1
                  ? "1 pagamento sem valor informado não entra nos totais."
                  : `${totals.withoutValue} pagamentos sem valor informado não entram nos totais.`}
              </p>
            ) : null}
          </section>

          <a
            href={`/agenda/relatorio/csv?ano=${year}`}
            download
            className={buttonClassName({ variant: "primary", block: true })}
          >
            <Download size={18} aria-hidden="true" />
            Baixar planilha de {year} (CSV)
          </a>
          <p className={styles.help}>
            Uma linha por pagamento: datas, plantão, origem, sentido, valores,
            situação e quem paga ou recebe, como você anotou. Abre no Excel, no
            Google Planilhas ou no Numbers.
          </p>

          <section className={styles.section} aria-labelledby="report-months">
            <h2 id="report-months" className={styles.title}>
              Por mês
            </h2>
            <ul className={styles.months}>
              {months.map(({ month, totals: value }) => (
                <li key={month} className={styles.month}>
                  <h3 className={styles.monthName}>
                    {capitalize(monthName(month))}
                  </h3>
                  <KeyValueList
                    items={lines
                      .filter(([key]) => value[key])
                      .map(([key, label]) => ({
                        label,
                        value: formatCurrency(value[key]),
                      }))}
                  />
                  {value.withoutValue ? (
                    <p className={styles.help}>
                      {value.withoutValue === 1
                        ? "1 sem valor informado"
                        : `${value.withoutValue} sem valor informado`}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <EmptyState
          icon={FileSpreadsheet}
          title={`Nenhum pagamento com data-limite em ${year}`}
        >
          Plantões e acordos com data-limite de pagamento aparecem aqui pelo mês
          do vencimento. Plantões sem data-limite ficam fora do relatório.
        </EmptyState>
      )}

      <InfoBanner>
        O relatório organiza o que está na sua agenda. O Repassafe não calcula
        impostos; confira os valores com seu contador.
      </InfoBanner>
      <InfoBanner>{PAYMENT_NOTICE}</InfoBanner>
    </AppScreen>
  );
}
