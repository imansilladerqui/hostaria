"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/ui/loading";
import { PageHeader } from "@/components/ui/panel";
import { Tour } from "@/features/tour/tour";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { type OverviewState, useOverview } from "../useOverview";

/** Capa 3 · el Resumen: una tarjeta por área del hotel. Llama a `useOverview` y pinta. */
export const OverviewView = () => {
  const state = useOverview();
  const { t } = useTranslation();

  return (
    <>
      <PageHeader title={t("title.overview")} subtitle={t("overview.subtitle")} />
      {state.isError ? (
        <div
          role="alert"
          className="flex items-center gap-4 rounded-panel border border-line bg-surface p-6"
        >
          <span className="mr-auto">{t("overview.loadError")}</span>
          <Button onClick={state.retry}>{t("common.retry")}</Button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <TodayCard state={state} />
          <AheadCard state={state} />
          <RatesCard state={state} />
          <HotelCard state={state} />
        </div>
      )}
      <Tour tour={state.tour} />
    </>
  );
};

/** Escalonar la entrada de las tarjetas guía la vista de arriba abajo, sin hacer esperar. */
const stagger = (index: number): CSSProperties => ({ animationDelay: `${index * 60}ms` });

const Card = ({
  "data-tour": tour,
  index,
  title,
  href,
  linkLabel,
  children,
}: {
  "data-tour": string;
  index: number;
  title: string;
  href: string;
  linkLabel: string;
  children: ReactNode;
}) => (
  <section
    data-tour={tour}
    aria-label={title}
    style={stagger(index)}
    className="group flex animate-rise flex-col gap-4 rounded-panel border border-line bg-surface p-5 transition-[box-shadow,border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift motion-reduce:hover:translate-y-0"
  >
    <h2 className="font-display text-lg font-semibold">{title}</h2>
    <div className="flex flex-1 flex-col gap-4">{children}</div>
    <Link
      href={href}
      className="flex items-center gap-1.5 self-start font-semibold text-action hover:underline"
    >
      {linkLabel}
      <ArrowRight
        aria-hidden="true"
        size={16}
        className="transition-transform duration-200 group-hover:translate-x-1"
      />
    </Link>
  </section>
);

const Figure = ({
  value,
  label,
  tone = "text-ink",
}: {
  value: ReactNode;
  label: string;
  tone?: string;
}) => (
  <div className="flex flex-col gap-0.5">
    <span className={cn("text-[26px] leading-none font-bold tabular-nums", tone)}>{value}</span>
    <span className="text-xs text-muted">{label}</span>
  </div>
);

const CardLoading = () => {
  const { t } = useTranslation();
  return <Loading label={t("common.loading")} compact />;
};

const TodayCard = ({ state }: { state: OverviewState }) => {
  const { t } = useTranslation();
  return (
    <Card
      data-tour="today"
      index={0}
      title={t("overview.today")}
      href={state.today?.href ?? "/planning"}
      linkLabel={t("overview.todayLink")}
    >
      {state.today ? (
        <>
          <div className="flex items-end gap-4">
            <Figure value={state.today.occupancyLabel} label={t("overview.occupancyTonight")} />
            {/* La cifra de al lado ya dice el porcentaje: la barra es solo visual. */}
            <div
              aria-hidden="true"
              className="mb-1 h-2.5 flex-1 overflow-hidden rounded-full bg-ground"
            >
              <div
                className="h-full origin-left animate-grow rounded-full bg-action"
                style={{ width: `${state.today.occupancy * 100}%` }}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Figure value={state.today.arrivals} label={t("overview.arrive")} tone="text-action" />
            <Figure value={state.today.departures} label={t("overview.leave")} tone="text-leave" />
            <Figure
              value={`${state.today.occupied}/${state.today.totalRooms}`}
              label={t("overview.roomsOccupied")}
            />
          </div>
          {state.today.arrivalsWithoutRoom > 0 && (
            <p className="rounded-lg bg-danger-tint px-3 py-2 text-[13px] font-semibold text-danger">
              {t("overview.todayWithoutRoom", { count: state.today.arrivalsWithoutRoom })}
            </p>
          )}
        </>
      ) : (
        <CardLoading />
      )}
    </Card>
  );
};

const AheadCard = ({ state }: { state: OverviewState }) => {
  const { t } = useTranslation();
  return (
    <Card
      data-tour="ahead"
      index={1}
      title={t("overview.ahead")}
      href="/reservas"
      linkLabel={t("overview.aheadLink")}
    >
      {state.ahead ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Figure value={state.ahead.averageLabel} label={t("overview.averageOccupancy")} />
            <Figure value={state.ahead.reservations} label={t("overview.arrivalsBooked")} />
            <Figure value={state.ahead.revenueLabel} label={t("overview.revenue")} />
          </div>
          <div aria-hidden="true" className="flex h-12 items-end gap-[3px]">
            {state.ahead.bars.map((bar, index) => (
              <span
                key={bar.date}
                title={bar.label}
                style={{ height: `${bar.height}px`, animationDelay: `${index * 12}ms` }}
                className={cn(
                  "flex-1 origin-bottom animate-grow-up rounded-t-[2px]",
                  bar.full ? "bg-ink" : "bg-[#8c95a8]",
                )}
              />
            ))}
          </div>
          <p className="text-[13px] text-subtle">
            {t("overview.peak")}{" "}
            <Link
              href={state.ahead.peakHref}
              className="font-semibold text-action first-letter:uppercase hover:underline"
            >
              {state.ahead.peakLabel}
            </Link>
            {state.ahead.withoutRoom > 0 && (
              <>
                {" · "}
                <span className="font-semibold text-pending-ink">
                  {t("overview.withoutRoom", { count: state.ahead.withoutRoom })}
                </span>
              </>
            )}
          </p>
        </>
      ) : (
        <CardLoading />
      )}
    </Card>
  );
};

const RatesCard = ({ state }: { state: OverviewState }) => {
  const { t } = useTranslation();
  return (
    <Card
      data-tour="rates"
      index={2}
      title={t("overview.prices")}
      href="/tarifas"
      linkLabel={t("overview.pricesLink")}
    >
      {state.rates ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Figure
              value={state.rates.missingNights}
              label={t("overview.missingNights")}
              tone={state.rates.missingNights > 0 ? "text-danger" : "text-ok-ink"}
            />
            <Figure value={state.rates.activePlans} label={t("overview.plansOnSale")} />
          </div>
          {state.rates.missingNights === 0 ? (
            <p className="rounded-lg bg-ok px-3 py-2 text-[13px] font-semibold text-ok-ink">
              {t("overview.allPriced")}
            </p>
          ) : (
            <div className="flex flex-col gap-1.5 text-[13px]">
              <p className="text-subtle">
                {t("overview.firstMissing")}{" "}
                <strong className="text-ink">{state.rates.firstMissingLabel}</strong>.
              </p>
              <ul className="flex flex-col gap-1">
                {state.rates.gaps.map((gap) => (
                  <li
                    key={`${gap.planCode}-${gap.typeCode}`}
                    className="flex items-center gap-2 rounded-lg bg-ground px-3 py-1.5"
                  >
                    <span className="font-semibold">{gap.planCode}</span>
                    <span className="text-muted">·</span>
                    <span className="mr-auto">{gap.typeCode}</span>
                    <span className="tabular-nums text-danger">
                      {t("overview.nights", { count: gap.nights })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <CardLoading />
      )}
    </Card>
  );
};

const HotelCard = ({ state }: { state: OverviewState }) => {
  const { t } = useTranslation();
  return (
    <Card
      data-tour="hotel"
      index={3}
      title={t("overview.hotel")}
      href="/ajustes"
      linkLabel={t("overview.hotelLink")}
    >
      {state.inventory ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Figure value={state.inventory.rooms} label={t("overview.roomsOnSale")} />
            <Figure value={state.inventory.types} label={t("overview.types")} />
            <Figure value={state.inventory.floors} label={t("overview.floors")} />
          </div>
          <ul className="flex flex-col gap-1 text-[13px] text-subtle">
            {state.inventory.inactiveRooms > 0 && (
              <li>{t("overview.inactive", { count: state.inventory.inactiveRooms })}</li>
            )}
            {state.inventory.roomsWithoutFloor > 0 && (
              <li>{t("overview.withoutFloor", { count: state.inventory.roomsWithoutFloor })}</li>
            )}
            {state.inventory.inactiveRooms === 0 && state.inventory.roomsWithoutFloor === 0 && (
              <li>{t("overview.allGood")}</li>
            )}
          </ul>
        </>
      ) : (
        <CardLoading />
      )}
    </Card>
  );
};
