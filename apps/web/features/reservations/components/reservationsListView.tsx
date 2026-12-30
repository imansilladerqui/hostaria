"use client";

import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Empty, PageHeader, Section, Table } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { SectionProposals } from "@/features/ai/components/proposalCards";
import { Tour } from "@/features/tour/tour";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { STATUS_FILTERS, type StatusFilter } from "../reservationsList";
import { type ReservationsListState, useReservationsList } from "../useReservationsList";

const stagger = (index: number): CSSProperties => ({ animationDelay: `${index * 40}ms` });

/** Capa 3 · Reservas: el día de recepción, la semana, o la lista con filtros. */
export const ReservationsListView = () => {
  const state = useReservationsList();
  const { t } = useTranslation();
  return (
    <>
      <PageHeader
        title={t("title.reservations")}
        subtitle={t("reservations.subtitle")}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <label
              data-tour="reservations-search"
              className="flex h-11 min-w-72 items-center gap-2 rounded-control border border-line-strong bg-surface px-3 focus-within:border-action"
            >
              <Search aria-hidden="true" size={18} className="text-muted" />
              <span className="sr-only">{t("reservations.search")}</span>
              <input
                type="search"
                value={state.search}
                onChange={(event) => state.setSearch(event.target.value)}
                placeholder={t("reservations.searchPlaceholder")}
                className="min-w-0 flex-1 bg-transparent"
              />
            </label>
            <fieldset
              data-tour="reservations-modes"
              aria-label={t("reservations.whatToSee")}
              className="flex gap-1 rounded-control border border-line bg-surface p-1"
            >
              {state.modes.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={mode.active}
                  onClick={() => state.setMode(mode.id)}
                  className={cn(
                    "h-9 cursor-pointer rounded-lg px-3.5 text-[13px] font-semibold transition-colors",
                    mode.active ? "bg-ink text-white" : "text-subtle hover:bg-ground",
                  )}
                >
                  {mode.label}
                </button>
              ))}
            </fieldset>
          </div>
        }
      />

      {/* En pantallas anchas, el lateral va a la derecha; en estrechas, arriba: la propuesta se ve primero. */}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
        {state.mode !== "all" && !state.loading && <Aside state={state} />}
        <div className={cn("min-w-0", state.refreshing && "opacity-60")}>
          {state.loading ? (
            <Loading label={t("reservations.loading")} />
          ) : state.mode === "today" ? (
            <TodayLanes state={state} />
          ) : state.mode === "upcoming" ? (
            <Upcoming state={state} />
          ) : (
            <AllReservations state={state} />
          )}
        </div>
      </div>
      <Tour tour={state.tour} />
    </>
  );
};

type Item = ReservationsListState["lanes"][number]["items"][number];

const LANE_STYLES = {
  arrive: { border: "border-action", count: "text-action" },
  stay: { border: "border-ink", count: "text-ink" },
  leave: { border: "border-leave", count: "text-leave" },
} as const;

const TodayLanes = ({ state }: { state: ReservationsListState }) => {
  const { t } = useTranslation();
  return (
    <div data-tour="reservations-lanes" className="grid items-start gap-4 md:grid-cols-3">
      {state.lanes.map((lane) => (
        <section key={lane.id} aria-label={lane.title} className="flex flex-col gap-2.5">
          <div
            className={cn(
              "flex items-baseline gap-2 border-b-[3px] pb-2",
              LANE_STYLES[lane.tone].border,
            )}
          >
            <h2 className="font-display text-lg font-semibold">{lane.title}</h2>
            <span
              className={cn(
                "ml-auto text-[22px] font-bold tabular-nums",
                LANE_STYLES[lane.tone].count,
              )}
            >
              {lane.items.length}
            </span>
          </div>
          {lane.items.length === 0 ? (
            <p className="rounded-control border border-dashed border-line-strong px-3 py-5 text-center text-[13px] text-muted">
              {state.search ? t("reservations.noMatch") : t("reservations.nobodyToday")}
            </p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {lane.items.map((item, index) => (
                <ReservationCard key={item.id} item={item} index={index} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
};

const ReservationCard = ({ item, index }: { item: Item; index: number }) => {
  const { t } = useTranslation();
  return (
    <li
      style={stagger(index)}
      className={cn(
        "flex animate-rise flex-col gap-2 rounded-panel border bg-surface p-3.5 transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-lift motion-reduce:hover:translate-y-0",
        item.roomId === null && item.status === "confirmed" ? "border-danger" : "border-line",
      )}
    >
      <div className="flex items-baseline gap-2">
        <Link href={`/reservas/${item.id}`} className="font-bold text-action hover:underline">
          {item.code}
        </Link>
        {item.status === "checked_in" && <Badge tone="ok">{t("status.checked_in")}</Badge>}
        <span className="ml-auto text-xs text-muted">{item.source}</span>
      </div>
      <strong className="text-[15px]">{item.guestName}</strong>
      <span className="text-[13px] text-subtle">
        {item.stay} · {item.people}
      </span>
      <div className="flex items-center gap-2">
        <RoomChip item={item} />
        <span className="ml-auto text-[13px] font-semibold tabular-nums">{item.total}</span>
      </div>
    </li>
  );
};

const RoomChip = ({ item }: { item: Item }) => {
  const { t } = useTranslation();
  return item.roomNumber ? (
    <Link
      href={item.planningHref}
      aria-label={t("reservations.roomInPlanning", { number: item.roomNumber })}
      className="inline-flex items-baseline gap-1.5 rounded-lg border border-line-strong px-2.5 py-1 transition-colors hover:border-action hover:bg-action-tint"
    >
      <span className="font-display font-semibold">{item.roomNumber}</span>
      <span className="text-[11px] font-semibold text-muted">{item.typeCode}</span>
    </Link>
  ) : (
    <Link
      href={item.planningHref}
      aria-label={t("reservations.noRoomAssign", { type: item.typeCode })}
      className="inline-flex items-baseline gap-1.5 rounded-lg border border-dashed border-danger bg-danger-tint px-2.5 py-1 font-semibold text-danger hover:underline"
    >
      {t("reservations.noRoom")}
      <span className="text-[11px]">{item.typeCode}</span>
    </Link>
  );
};

const Upcoming = ({ state }: { state: ReservationsListState }) => {
  const { t } = useTranslation();
  return state.upcoming.length === 0 ? (
    <Empty>
      {state.search ? t("reservations.upcoming.noMatch") : t("reservations.upcoming.empty")}
    </Empty>
  ) : (
    <div data-tour="reservations-lanes" className="flex flex-col gap-4">
      {state.upcoming.map((day) => (
        <section
          key={day.date}
          aria-label={day.label}
          className="grid animate-rise gap-3 md:grid-cols-[130px_minmax(0,1fr)]"
        >
          <div className="flex flex-col gap-0.5 border-ink pt-1.5 md:border-r-2 md:pr-3">
            <h2 className="font-display text-xl font-semibold first-letter:uppercase">
              {day.label}
            </h2>
            <span className="text-xs text-muted">{day.summary}</span>
          </div>
          <ul className="flex flex-col gap-1.5">
            {day.movements.map((movement) => (
              <li
                key={`${movement.kind}-${movement.id}`}
                className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 rounded-control border border-line bg-surface px-3.5 py-2.5 transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-lift motion-reduce:hover:translate-y-0"
              >
                <span
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[11px] font-bold text-white",
                    movement.kind === "arrive" ? "bg-action" : "bg-leave",
                  )}
                >
                  {movement.kind === "arrive"
                    ? t("planning.kind.arrive")
                    : t("planning.kind.leave")}
                </span>
                <Link
                  href={`/reservas/${movement.id}`}
                  className="font-bold text-action hover:underline"
                >
                  {movement.code}
                </Link>
                <strong className="min-w-40">{movement.guestName}</strong>
                <span className="text-[13px] text-subtle">{movement.stay}</span>
                <span className="ml-auto">
                  <RoomChip item={movement} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
};

const Aside = ({ state }: { state: ReservationsListState }) => {
  const [arrivals, staying, departures] = state.lanes;
  const { t } = useTranslation();
  return (
    <aside className="grid min-w-0 items-start gap-4 sm:grid-cols-2 xl:order-last xl:grid-cols-1">
      <SectionProposals only={["assign"]} />
      <section
        aria-label={t("reservations.dayInNumbers")}
        className="grid grid-cols-3 gap-2 rounded-panel border border-line bg-surface p-4"
      >
        <Count
          value={arrivals.items.length}
          label={t("reservations.count.arrivals")}
          tone="text-action"
        />
        <Count
          value={staying.items.length}
          label={t("reservations.count.staying")}
          tone="text-ink"
        />
        <Count
          value={departures.items.length}
          label={t("reservations.count.departures")}
          tone="text-leave"
        />
      </section>
    </aside>
  );
};

const Count = ({ value, label, tone }: { value: number; label: string; tone: string }) => (
  <div className="flex flex-col gap-0.5">
    <span className={cn("text-2xl font-bold tabular-nums", tone)}>{value}</span>
    <span className="text-xs text-muted">{label}</span>
  </div>
);

const AllReservations = ({ state }: { state: ReservationsListState }) => {
  const { all } = state;
  const { t } = useTranslation();
  return (
    <div data-tour="reservations-lanes" className="flex flex-col gap-4">
      <Section title={t("reservations.all.filters")}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t("common.status")}>
            <Select
              value={all.status}
              onChange={(event) => all.setStatus(event.target.value as StatusFilter)}
            >
              {STATUS_FILTERS.map((filter) => (
                <option key={filter.value} value={filter.value}>
                  {t(filter.label)}
                </option>
              ))}
            </Select>
          </Field>
          <span className="flex items-center gap-1">
            <Button size="icon" aria-label={t("reservations.all.previous")} onClick={all.previous}>
              <ChevronLeft aria-hidden="true" size={18} />
            </Button>
            <Input
              type="date"
              aria-label={t("rates.bulk.from")}
              className="w-40"
              value={all.from}
              onChange={(event) => all.setFrom(event.target.value)}
            />
            <Button size="icon" aria-label={t("reservations.all.next")} onClick={all.next}>
              <ChevronRight aria-hidden="true" size={18} />
            </Button>
          </span>
          {all.from !== state.today && <Button onClick={all.goToday}>{t("common.today")}</Button>}
        </div>
      </Section>
      <Section
        title={t("reservations.all.title", {
          shown: all.rows.length,
          total: all.total,
          from: all.from,
          to: all.to,
        })}
      >
        {all.rows.length === 0 ? (
          <Empty>{t("reservations.all.empty")}</Empty>
        ) : (
          <Table className="[&_td]:whitespace-nowrap">
            <thead>
              <tr>
                <th>{t("reservations.col.booking")}</th>
                <th>{t("reservations.col.guest")}</th>
                <th>{t("reservations.col.checkIn")}</th>
                <th>{t("reservations.col.checkOut")}</th>
                <th>{t("reservations.col.room")}</th>
                <th>{t("reservations.col.source")}</th>
                <th>{t("common.status")}</th>
                <th className="text-right">{t("reservations.col.total")}</th>
              </tr>
            </thead>
            <tbody>
              {all.rows.map((row) => (
                <tr key={row.id} className="hover:bg-ground">
                  <td>
                    <Link
                      href={`/reservas/${row.id}`}
                      className="font-semibold text-action hover:underline"
                    >
                      {row.code}
                    </Link>
                  </td>
                  <td>{row.guestName}</td>
                  <td className="tabular-nums">{row.checkIn}</td>
                  <td className="tabular-nums">{row.checkOut}</td>
                  <td>
                    <Link
                      href={row.planningHref}
                      aria-label={t("reservations.seeInPlanning", { room: row.room })}
                      className="text-action hover:underline"
                    >
                      {row.room}
                    </Link>
                  </td>
                  <td>{row.source}</td>
                  <td>
                    <Badge tone={row.statusTone}>{row.statusLabel}</Badge>
                  </td>
                  <td className="text-right tabular-nums">{row.total}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>
    </div>
  );
};
