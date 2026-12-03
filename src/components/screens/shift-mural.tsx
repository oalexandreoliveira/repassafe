import { Calendar, SearchX, ShieldCheck } from "lucide-react";
import {
  AppScreen,
  Fab,
  GroupLabel,
  RootTopBar,
  ScreenHeading,
} from "@/components/ui/app-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchField, SelectField } from "@/components/ui/field";
import { FilterChipLink, FilterChipList } from "@/components/ui/filter-chip";
import { InfoBanner } from "@/components/ui/info-banner";
import { ShiftCard } from "@/components/ui/shift-card";
import { TabBar } from "@/components/ui/tab-bar";
import {
  formatDayHeading,
  formatHourRangeShort,
  formatPublishedAgo,
  formatShortDate,
} from "@/features/shifts/format";
import {
  groupByDay,
  muralFilters,
  muralHref,
  type MuralGroup,
  type MuralFilter,
} from "@/features/shifts/mural-filters";
import {
  offerGroupLabel,
  offerTitle,
  type OfferSummary,
} from "@/features/shifts/offer-view";
import type { StatusPresentation } from "@/features/shifts/presentation";
import styles from "./screens.module.css";

export type MuralItem = {
  offer: OfferSummary;
  status: StatusPresentation;
  isOwner: boolean;
};

function subtitle(groupsCount: number) {
  if (groupsCount === 0) return "Ofertas livres para profissionais aprovados";
  return "Ofertas livres e dos grupos aos quais você tem acesso";
}

/** S02 · Mural de plantões. */
export function ShiftMural({
  items,
  totalCount,
  groupsCount,
  groups = [],
  group = "todos",
  unread,
  canPublish,
  filter,
  query,
  failed = false,
  feedback,
  now,
  isApprover = false,
}: {
  /** Ofertas já filtradas, em ordem de início. */
  items: MuralItem[];
  /** Total antes do filtro, para distinguir "vazio" de "sem resultado". */
  totalCount: number;
  groupsCount: number;
  groups?: MuralGroup[];
  group?: string;
  unread: boolean;
  canPublish: boolean;
  filter: MuralFilter;
  query?: string;
  failed?: boolean;
  /** Mensagem de retorno de uma ação que não pôde ser concluída. */
  feedback?: string;
  now: Date;
  /** Aprovador em algum grupo: atalho para o painel de cobertura. */
  isApprover?: boolean;
}) {
  return (
    <AppScreen
      header={<RootTopBar unread={unread} />}
      tabBar={<TabBar canPublish={canPublish} />}
      floating={
        canPublish ? <Fab href="/plantoes/novo">Publicar plantão</Fab> : null
      }
    >
      <ScreenHeading
        title="Plantões abertos"
        subtitle={subtitle(groupsCount)}
      />
      {isApprover ? (
        <ButtonLink
          href="/cobertura"
          variant="ghost"
          block
          icon={<ShieldCheck size={18} aria-hidden="true" />}
        >
          Ver cobertura dos grupos que aprovo
        </ButtonLink>
      ) : null}
      {feedback ? (
        <InfoBanner variant="warning" role="alert">
          {feedback}
        </InfoBanner>
      ) : null}
      <form
        key={`${filter}:${query ?? ""}:${group}`}
        role="search"
        method="get"
        action="/plantoes"
        className={styles.stack}
      >
        {filter !== "todos" ? (
          <input type="hidden" name="filtro" value={filter} />
        ) : null}
        <SearchField
          label="Buscar setor, hospital ou grupo"
          name="q"
          defaultValue={query}
          placeholder="Buscar setor, hospital ou grupo"
        />
        <SelectField
          label="Origem das ofertas"
          name="grupo"
          defaultValue={group}
        >
          <option value="todos">Todas as ofertas disponíveis</option>
          <option value="livres">Somente ofertas livres</option>
          <option value="grupos">Todos os meus grupos</option>
          {groups.length ? (
            <optgroup label="Um grupo específico">
              {groups.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </SelectField>
        <Button type="submit" variant="secondary" block>
          Aplicar filtros
        </Button>
      </form>
      <FilterChipList label="Filtrar plantões">
        {muralFilters.map((chip) => (
          <FilterChipLink
            key={chip.id}
            selected={filter === chip.id}
            href={muralHref(
              filter === chip.id ? "todos" : chip.id,
              query,
              group,
            )}
          >
            {chip.label}
          </FilterChipLink>
        ))}
      </FilterChipList>
      {filter !== "todos" || group !== "todos" || query ? (
        <ButtonLink href="/plantoes" variant="ghost">
          Limpar filtros
        </ButtonLink>
      ) : null}

      {failed ? (
        <div className={styles.stack}>
          <InfoBanner variant="warning" role="alert">
            Não foi possível carregar os plantões. Verifique sua conexão e tente
            de novo.
          </InfoBanner>
          <ButtonLink
            href={muralHref(filter, query, group)}
            variant="secondary"
            block
          >
            Tentar de novo
          </ButtonLink>
        </div>
      ) : items.length ? (
        groupByDay(items, (item) => item.offer.startsAt).map((day) => (
          <div key={day[0].offer.startsAt} className={styles.dayGroup}>
            <GroupLabel>{formatDayHeading(day[0].offer.startsAt)}</GroupLabel>
            {day.map(({ offer, status, isOwner }) => {
              const first = offer.id === items[0].offer.id;
              const meta = [
                offer.publishedAt
                  ? formatPublishedAgo(offer.publishedAt, now)
                  : null,
                isOwner ? "Seu plantão" : null,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <ShiftCard
                  key={offer.id}
                  status={status}
                  group={offerGroupLabel(offer)}
                  title={offerTitle(offer)}
                  date={formatShortDate(offer.startsAt)}
                  time={formatHourRangeShort(offer.startsAt, offer.endsAt)}
                  meta={meta || undefined}
                  href={first ? undefined : `/plantoes/${offer.id}`}
                  action={
                    first ? (
                      <ButtonLink
                        href={`/plantoes/${offer.id}`}
                        size="sm"
                        block
                      >
                        Ver plantão
                      </ButtonLink>
                    ) : undefined
                  }
                />
              );
            })}
          </div>
        ))
      ) : totalCount === 0 ? (
        <EmptyState
          icon={Calendar}
          title="Nenhum plantão disponível agora"
          action={
            canPublish ? (
              <ButtonLink href="/plantoes/novo" block>
                Publicar plantão
              </ButtonLink>
            ) : undefined
          }
        />
      ) : (
        <EmptyState
          icon={SearchX}
          title="Nenhum plantão neste filtro"
          action={
            <ButtonLink href={muralHref("todos")} variant="secondary" block>
              Ver todos os plantões
            </ButtonLink>
          }
        >
          Há plantões publicados fora desta busca ou deste filtro.
        </EmptyState>
      )}
    </AppScreen>
  );
}
