"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/ui/loading";
import { PageHeader } from "@/components/ui/panel";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { type MyHotelsState, useMyHotels } from "../useMyHotels";

const stagger = (index: number): CSSProperties => ({ animationDelay: `${index * 60}ms` });

/** Capa 3 · «Mis hoteles»: el estado de hoy de cada hotel, lo que pide atención primero. */
export const MyHotelsView = () => {
  const state = useMyHotels();
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t("title.myHotels")} subtitle={t("myHotels.subtitle")} />
      {state.isError ? (
        <div
          role="alert"
          className="flex items-center gap-4 rounded-panel border border-line bg-surface p-6"
        >
          <span className="mr-auto">{t("myHotels.loadError")}</span>
          <Button onClick={state.retry}>{t("common.retry")}</Button>
        </div>
      ) : state.loading ? (
        <Loading label={t("myHotels.loading")} />
      ) : (
        <>
          <Totals state={state} />
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {state.hotels.map((hotel, index) => (
              <HotelCard key={hotel.id} hotel={hotel} index={index} state={state} />
            ))}
          </ul>
        </>
      )}
    </>
  );
};

const Totals = ({ state }: { state: MyHotelsState }) => {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t("myHotels.totalsLabel")}
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
    >
      <Figure value={state.totals.occupancy} label={t("myHotels.totalOccupancy")} />
      <Figure
        value={state.totals.arrivals}
        label={t("myHotels.arrivalsToday")}
        tone="text-action"
      />
      <Figure value={state.totals.revenue ?? "—"} label={t("myHotels.booked30")} />
      <Figure
        value={state.totals.pending}
        label={t("myHotels.pending")}
        tone={state.totals.pending > 0 ? "text-danger" : "text-ok-ink"}
      />
    </section>
  );
};

const Figure = ({
  value,
  label,
  tone = "text-ink",
}: {
  value: string | number;
  label: string;
  tone?: string;
}) => (
  <div className="flex flex-col gap-1 rounded-panel border border-line bg-surface p-4">
    <span className={cn("text-[26px] leading-none font-bold tabular-nums", tone)}>{value}</span>
    <span className="text-xs text-muted">{label}</span>
  </div>
);

type Hotel = MyHotelsState["hotels"][number];

const HotelCard = ({
  hotel,
  index,
  state,
}: {
  hotel: Hotel;
  index: number;
  state: MyHotelsState;
}) => {
  const { t } = useTranslation();
  return (
    <li
      aria-label={hotel.name}
      style={stagger(index)}
      className="flex animate-rise flex-col gap-4 rounded-panel border border-line bg-surface p-5 transition-[box-shadow,border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift motion-reduce:hover:translate-y-0"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-lg font-bold text-white",
            hotel.color,
          )}
        >
          {hotel.initials}
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 className="truncate text-base font-bold">{hotel.name}</h2>
          <span className="text-xs text-muted">
            {t("myHotels.rooms", { count: hotel.rooms, role: hotel.roleLabel })}
          </span>
        </div>
        {hotel.current && (
          <span className="ml-auto rounded-full bg-ok px-2.5 py-0.5 text-xs font-semibold text-ok-ink">
            {t("myHotels.youAreHere")}
          </span>
        )}
      </div>

      <div className="flex items-end gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="font-display text-[34px] leading-none font-semibold tabular-nums">
            {hotel.occupancyLabel}
          </span>
          <span className="text-xs text-muted">{t("myHotels.occupancyTonight")}</span>
        </div>
        <div
          aria-hidden="true"
          className="mb-1.5 h-2 flex-1 overflow-hidden rounded-full bg-ground"
        >
          <div
            className="h-full origin-left animate-grow rounded-full bg-action"
            style={{ width: `${hotel.occupancy * 100}%` }}
          />
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-2">
        <Stat value={hotel.arrivals} label={t("myHotels.arrive")} tone="text-action" />
        <Stat value={hotel.departures} label={t("myHotels.leave")} tone="text-leave" />
        <Stat value={hotel.revenue} label={t("myHotels.days30")} />
      </dl>

      {hotel.issues.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {hotel.issues.map((issue) => (
            <li
              key={issue.text}
              className={cn(
                "rounded-lg px-3 py-2 text-[13px] font-semibold",
                issue.tone === "danger"
                  ? "bg-danger-tint text-danger"
                  : "bg-pending text-pending-ink",
              )}
            >
              {issue.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg bg-ok px-3 py-2 text-[13px] font-semibold text-ok-ink">
          {t("myHotels.nothingPending")}
        </p>
      )}

      <div className="mt-auto">
        {hotel.current ? (
          <Link href="/resumen" className="font-semibold text-action hover:underline">
            {t("myHotels.openOverview")}
          </Link>
        ) : (
          <Button onClick={() => state.switchTo(hotel.id)} disabled={state.switching}>
            {t("myHotels.enter", { name: hotel.name })}
          </Button>
        )}
      </div>
    </li>
  );
};

const Stat = ({
  value,
  label,
  tone = "text-ink",
}: {
  value: string | number;
  label: string;
  tone?: string;
}) => (
  <div className="flex flex-col">
    <dt className="sr-only">{label}</dt>
    <dd className={cn("text-lg font-bold tabular-nums", tone)}>{value}</dd>
    <span aria-hidden="true" className="text-xs text-muted">
      {label}
    </span>
  </div>
);
