"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/ui/loading";
import { STATUS_KEYS, STATUS_TONES } from "@/features/reservations/reservationDetail";
import type { NewReservationStart } from "@/features/reservations/useNewReservation";
import { Tour } from "@/features/tour/tour";
import type { Translate, TranslationKey } from "@/lib/i18n";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import type { BuildingFilter, Tile, TileKind } from "../building";
import { type BuildingState, useBuilding } from "../useBuilding";

/** Capa 3 · la vista «Edificio»: llama a `useBuilding` y pinta. Ninguna regla vive aquí. */

export const BuildingView = ({
  onNewReservation,
}: {
  onNewReservation: (start: NewReservationStart) => void;
}) => {
  const state = useBuilding({ onNewReservation });
  const { t } = useTranslation();

  if (state.isError)
    return (
      <div
        role="alert"
        className="flex items-center gap-4 rounded-panel border border-line bg-surface p-6"
      >
        <span className="mr-auto">{t("planning.loadError")}</span>
        <Button onClick={state.retry}>{t("common.retry")}</Button>
      </div>
    );

  return (
    <>
      <DayStrip state={state} />
      <div className="flex flex-wrap items-start gap-5">
        <main className="flex min-w-0 flex-[999_1_640px] flex-col gap-3">
          <Toolbar state={state} />
          {state.picking && <PickingBanner state={state} />}
          {state.isPending ? (
            <Loading label={t("planning.loadingBuilding")} />
          ) : (
            <Floors state={state} />
          )}
          <Legend />
        </main>
        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-3 lg:max-w-[400px]">
          {state.room && <RoomPanel key={state.room.id} state={state} />}
          <DaySummary state={state} />
          <Queue state={state} />
        </aside>
      </div>
      <Tour tour={state.tour} />
    </>
  );
};

const DayStrip = ({ state }: { state: BuildingState }) => {
  const { t } = useTranslation();
  return (
    <section
      data-tour="days"
      aria-label={t("planning.pickDay")}
      className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto flex flex-col">
          <h2 className="font-display text-xl font-semibold tracking-tight first-letter:uppercase">
            {state.title}
          </h2>
          <span className="text-xs text-muted">{t("planning.stripHelp")}</span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("planning.weekBefore")}
          onClick={state.previousWindow}
        >
          <ChevronLeft aria-hidden="true" size={18} />
        </Button>
        <span className="min-w-28 text-center text-sm font-semibold" aria-live="polite">
          {state.rangeLabel}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("planning.weekAfter")}
          onClick={state.nextWindow}
        >
          <ChevronRight aria-hidden="true" size={18} />
        </Button>
        <Button onClick={state.goToToday} disabled={state.isToday}>
          {t("common.today")}
        </Button>
      </div>
      {state.isPending ? (
        <Loading label={t("common.loading")} compact />
      ) : (
        <div className="grid grid-cols-7 gap-1.5 md:grid-cols-14">
          {state.days.map((day) => (
            <button
              key={day.date}
              type="button"
              aria-pressed={day.isSelected}
              aria-label={day.longLabel}
              onClick={() => state.selectDay(day.date)}
              className={cn(
                "flex min-h-24 cursor-pointer flex-col items-center gap-1 rounded-[10px] border px-1 py-2 transition-[background-color,transform] duration-150 hover:-translate-y-0.5",
                day.isSelected
                  ? "border-2 border-action bg-action-tint"
                  : cn("border-transparent hover:bg-ground", day.isWeekend && "bg-ground"),
              )}
            >
              <span
                className={cn(
                  "text-xs font-semibold capitalize",
                  day.isSelected ? "text-action-ink" : "text-subtle",
                )}
              >
                {day.label} {day.isToday ? "" : day.number}
              </span>
              <span aria-hidden="true" className="flex h-10 w-full items-end justify-center">
                <span
                  className={cn(
                    "block w-3/5 rounded-t transition-[height,background-color] duration-300 ease-out-soft",
                    day.full ? "bg-ink" : day.isSelected ? "bg-action" : "bg-[#8c95a8]",
                  )}
                  style={{ height: `${Math.max(4, Math.round(day.occupancy * 40))}px` }}
                />
              </span>
              <span
                className={cn(
                  "text-[13px] tabular-nums",
                  day.fewLeft ? "font-bold text-danger" : "text-muted",
                )}
              >
                {day.free}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};

const FILTERS: { id: BuildingFilter; label: TranslationKey }[] = [
  { id: "all", label: "planning.filter.all" },
  { id: "occupied", label: "planning.filter.occupied" },
  { id: "free", label: "planning.filter.free" },
];

const Toolbar = ({ state }: { state: BuildingState }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <fieldset
        data-tour="filters"
        className="flex gap-1 rounded-control border border-line bg-surface p-1"
      >
        <legend className="sr-only">{t("planning.filter.legend")}</legend>
        {FILTERS.map((filter) => (
          <button
            key={filter.id}
            type="button"
            aria-pressed={state.filter === filter.id}
            onClick={() => state.setFilter(filter.id)}
            disabled={Boolean(state.picking)}
            className={cn(
              "h-9 cursor-pointer rounded-[7px] px-3.5 text-[13px] font-semibold disabled:cursor-default disabled:opacity-50",
              state.filter === filter.id ? "bg-ink text-white" : "text-subtle hover:bg-ground",
            )}
          >
            {t(filter.label)}
          </button>
        ))}
      </fieldset>
    </div>
  );
};

const PickingBanner = ({ state }: { state: BuildingState }) => {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="flex animate-rise flex-wrap items-center gap-3 rounded-panel border border-ok-ink/30 bg-ok px-4 py-3 text-ok-ink"
    >
      <span className="mr-auto">
        {t("planning.picking", {
          guest: state.picking?.guestName ?? "",
          code: state.picking?.code ?? "",
          range: state.picking?.range ?? "",
        })}
      </span>
      <Button onClick={state.cancelPick}>{t("common.cancel")}</Button>
    </div>
  );
};

const KIND: Record<TileKind, { tag: TranslationKey; tile: string; tagClass: string }> = {
  arrive: {
    tag: "planning.kind.arrive",
    tile: "border-2 border-action bg-surface",
    tagClass: "bg-action text-white",
  },
  swap: {
    tag: "planning.kind.swap",
    tile: "border-2 border-action bg-surface",
    tagClass: "bg-leave text-white",
  },
  leave: {
    tag: "planning.kind.leave",
    tile: "border border-leave bg-leave-tint",
    tagClass: "bg-leave text-white",
  },
  stay: {
    tag: "planning.kind.stay",
    tile: "border border-occupied bg-occupied",
    tagClass: "bg-surface text-subtle",
  },
  free: {
    tag: "planning.kind.free",
    tile: "border border-dashed border-[#a9b0be] bg-surface",
    tagClass: "bg-ground text-muted",
  },
};

const detailOf = (tile: Tile, t: Translate) => {
  if (tile.kind === "swap") return t("planning.detail.before", { name: tile.leaving ?? "" });
  if (tile.kind === "leave") return t("planning.detail.freeTonight");
  if (tile.kind === "arrive" && tile.nights) return t("planning.nights", { count: tile.nights });
  if (tile.kind === "stay" && tile.checkOut)
    return t("planning.detail.leavesOn", { day: Number(tile.checkOut.slice(8)) });
  return "";
};

const Floors = ({ state }: { state: BuildingState }) => {
  const { t } = useTranslation();
  return (
    // La clave es el día: al cambiarlo, el edificio entra de nuevo y se nota que cambió la fecha.
    <div key={state.title} data-tour="building" className="flex flex-col gap-3">
      {state.floors.map((floor, floorIndex) => (
        <section
          key={floor.key}
          aria-label={
            floor.label === null
              ? t("planning.noFloor")
              : t("planning.floor", { floor: floor.label })
          }
          className="grid grid-cols-[52px_minmax(0,1fr)] gap-3"
        >
          <div className="flex flex-col justify-center gap-0.5 border-r-2 border-ink pr-2">
            <span className="font-display text-xl leading-none font-semibold">
              {floor.label ?? "—"}
            </span>
            <span className="text-[11px] text-muted">{t("planning.floorWord")}</span>
            <span className="text-[11px] text-muted tabular-nums">
              {floor.occupied}/{floor.tiles.length}
            </span>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2">
            {floor.tiles.map((tile, tileIndex) => (
              <RoomTile
                key={tile.roomId}
                tile={tile}
                state={state}
                delay={Math.min(floorIndex * 60 + tileIndex * 18, 320)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};

const RoomTile = ({
  tile,
  state,
  delay,
}: {
  tile: Tile;
  state: BuildingState;
  /** Milisegundos de retraso de la entrada: de arriba abajo y de izquierda a derecha. */
  delay: number;
}) => {
  const { t } = useTranslation();
  const kind = KIND[tile.kind];
  const selected = state.selectedRoomId === tile.roomId;
  const candidate = state.picking && tile.candidate;
  return (
    <button
      type="button"
      onClick={() => state.pressTile(tile)}
      aria-pressed={state.picking ? undefined : selected}
      disabled={Boolean(state.picking) && !tile.candidate}
      aria-label={`${t("planning.tileLabel", { number: tile.number, type: tile.typeCode, state: t(kind.tag) })}${tile.guest ? `, ${tile.guest}` : ""}${candidate ? t("planning.assignHereLower") : ""}`}
      style={{ animationDelay: `${delay}ms` }}
      className={cn(
        // Hover: la tarjeta se levanta y proyecta sombra; al pulsar baja (respuesta física).
        "flex min-h-28 min-w-0 animate-rise cursor-pointer flex-col items-start gap-1 rounded-[10px] p-2.5 text-left transition-[transform,box-shadow,opacity,background-color,border-color] duration-150 ease-out-soft enabled:hover:-translate-y-0.5 enabled:hover:shadow-lift enabled:active:translate-y-0 enabled:active:shadow-none disabled:cursor-default",
        candidate ? "border-2 border-ok-ink bg-ok" : kind.tile,
        selected && !state.picking && "outline-2 outline-offset-2 outline-ink",
        !tile.matches && "opacity-30",
      )}
    >
      <span className="flex w-full items-baseline justify-between gap-1">
        <span className="font-display text-lg leading-none font-semibold tabular-nums">
          {tile.number}
        </span>
        <span className="text-[10px] font-semibold tracking-wide text-muted">{tile.typeCode}</span>
      </span>
      {candidate ? (
        <span className="rounded-[5px] bg-ok-ink px-1.5 py-0.5 text-[10px] font-bold text-white">
          {tile.candidate === "same" ? t("planning.assignHere") : t("planning.otherType")}
        </span>
      ) : (
        <span
          className={cn(
            "max-w-full truncate rounded-[5px] px-1.5 py-0.5 text-[10px] font-bold",
            kind.tagClass,
          )}
        >
          {t(kind.tag)}
        </span>
      )}
      <span
        className={cn(
          "w-full truncate text-[13px] font-semibold",
          tile.guest && tile.kind !== "leave" ? "text-ink" : "text-muted",
        )}
      >
        {tile.guest ?? "—"}
      </span>
      <span className="w-full truncate text-[11px] text-muted">{detailOf(tile, t)}</span>
      <span aria-hidden="true" className="mt-auto grid w-full grid-cols-14 items-end gap-px">
        {tile.strip.map((busy, index) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: la posición ES el día de la franja
            key={index}
            className={cn("block h-1.5 rounded-[1px]", busy ? "bg-subtle" : "bg-line-strong")}
          />
        ))}
      </span>
    </button>
  );
};

const Legend = () => {
  const { t } = useTranslation();
  return (
    <footer
      data-tour="states"
      className="flex flex-wrap items-center gap-x-5 gap-y-2 pl-16 text-[13px] text-subtle"
    >
      {[
        ["border-2 border-action", t("planning.legend.arrives")],
        ["border border-leave bg-leave-tint", t("planning.legend.leaves")],
        ["bg-occupied", t("planning.kind.stay")],
        ["border border-dashed border-[#a9b0be] bg-surface", t("planning.kind.free")],
      ].map(([swatch, label]) => (
        <span key={label} className="flex items-center gap-2">
          <span aria-hidden="true" className={`size-3.5 rounded ${swatch}`} />
          {label}
        </span>
      ))}
      <span className="text-muted">{t("planning.legend.strip")}</span>
    </footer>
  );
};

const DaySummary = ({ state }: { state: BuildingState }) => {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t("planning.summary.label")}
      className="grid grid-cols-3 gap-2 rounded-panel border border-line bg-surface p-4"
    >
      {[
        {
          value: state.stats?.arrivals,
          label: t("planning.summary.arrivals"),
          className: "text-action",
        },
        {
          value: state.stats?.departures,
          label: t("planning.summary.departures"),
          className: "text-leave",
        },
        { value: state.stats?.free, label: t("planning.summary.free"), className: "text-ink" },
      ].map((item) => (
        <div key={item.label} className="flex flex-col gap-0.5">
          {state.stats ? (
            <span
              key={`${state.title}-${item.value}`}
              className={cn("animate-fade text-2xl font-bold tabular-nums", item.className)}
            >
              {item.value}
            </span>
          ) : (
            <span className="text-2xl font-bold text-line-strong">—</span>
          )}
          <span className="text-xs text-muted">{item.label}</span>
        </div>
      ))}
    </section>
  );
};

const RoomPanel = ({ state }: { state: BuildingState }) => {
  const room = state.room;
  const { t } = useTranslation();
  if (!room) return null;
  return (
    <section
      aria-label={t("planning.room.title", { number: room.number })}
      className="flex animate-slide-in flex-col gap-3 rounded-panel border border-line bg-surface p-4"
    >
      <div className="flex items-start gap-2">
        <div className="mr-auto flex flex-col">
          <h2 className="font-display text-xl font-semibold">
            {t("planning.room.title", { number: room.number })}
          </h2>
          <span className="text-[13px] text-muted">
            {room.typeName}
            {room.floor !== null && t("planning.room.floor", { floor: room.floor })}
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("common.close")}
          onClick={state.closeRoom}
        >
          <X aria-hidden="true" size={18} />
        </Button>
      </div>
      {room.stays.length === 0 ? (
        <p className="text-[13px] text-muted">{t("planning.room.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {room.stays.map((stay) => (
            <li
              key={stay.id}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-ground px-3 py-2"
            >
              <Link
                href={`/reservas/${stay.id}`}
                className="font-semibold text-action hover:underline"
              >
                {stay.code}
              </Link>
              <span className="mr-auto truncate text-[13px] font-semibold">{stay.guestName}</span>
              <Badge tone={STATUS_TONES[stay.status]}>{t(STATUS_KEYS[stay.status])}</Badge>
              <span className="w-full text-[13px] text-muted tabular-nums">{stay.range}</span>
              {stay.canMove && (
                <Button className="h-9 px-3" onClick={() => state.pick(stay.id)}>
                  {t("planning.room.move")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {state.canEdit && room.freeTonight && (
        <Button variant="primary" onClick={room.newHere}>
          {t("planning.room.newHere")}
        </Button>
      )}
    </section>
  );
};

const Queue = ({ state }: { state: BuildingState }) => {
  const { t } = useTranslation();
  return (
    <section
      data-tour="queue"
      aria-label={t("planning.queue.label")}
      className="flex flex-col gap-2 rounded-panel border border-line bg-surface p-4"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{t("planning.queue.title")}</h2>
        <span className="text-xs text-muted">
          {state.canEdit
            ? t("planning.queue.hint")
            : t("planning.queue.pending", { count: state.queue.length })}
        </span>
      </div>
      {state.queue.length === 0 ? (
        <p className="text-[13px] text-muted">{t("planning.queue.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {state.queue.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => state.pick(item.id)}
                disabled={!state.canEdit}
                aria-pressed={item.isPicking}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] border border-dashed p-2.5 text-left transition-[transform,background-color,border-color] duration-150 enabled:hover:-translate-x-0.5 disabled:cursor-default",
                  item.isPicking ? "border-ok-ink bg-ok" : "border-[#8c95a8] hover:bg-ground",
                )}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-semibold">{item.guestName}</span>
                  <span className="text-xs text-muted">{item.when}</span>
                </span>
                <span className="rounded-md bg-ground px-1.5 py-0.5 text-[11px] font-bold text-subtle">
                  {item.typeCode}
                </span>
                <span className="w-16 text-right text-xs text-muted">{item.source}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
