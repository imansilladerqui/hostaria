import { addDays, eachDate, todayIn } from "@hostaria/shared";
import { planningHref } from "@/features/planning/planningLink";
import { useHotelQuery, usePlanningQuery } from "@/features/planning/usePlanningQuery";
import { useDailyRatesQuery } from "@/features/rates/useRatesQuery";
import { useRatePlansQuery, useRoomsQuery } from "@/features/reservations/useNewReservationQuery";
import { useSession } from "@/features/session/useSession";
import { OVERVIEW_TOUR } from "@/features/tour/tourSteps";
import { useTour } from "@/features/tour/useTour";
import { money } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import { summarizeAhead, summarizeInventory, summarizeRates, summarizeToday } from "./overview";

/** Lo que miramos por delante: un mes, lo que recepción y dirección planifican de verdad. */
const OVERVIEW_DAYS = 30;

/**
 * Capa 2 · el Resumen: pide lo que necesita (planning de un mes, precios, planes y
 * habitaciones, todo cacheado y compartido con las demás pantallas) y lo traduce a frases.
 */
export const useOverview = () => {
  const session = useSession();
  const { t, intl } = useTranslation();
  const percent = (value: number) => t("common.percent", { value: Math.round(value * 100) });
  const dayLabel = (date: string) =>
    new Date(`${date}T12:00:00`).toLocaleDateString(intl, {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  const hotel = useHotelQuery();
  const today = todayIn(hotel.data?.timezone ?? "Europe/Madrid");
  const last = addDays(today, OVERVIEW_DAYS - 1);
  const days = eachDate(today, last);
  const currency = hotel.data?.currency ?? "EUR";

  // Desde ayer: así se sabe quién sale hoy (su estancia terminó anoche).
  const planningQuery = usePlanningQuery(addDays(today, -1), last);
  const ratesQuery = useDailyRatesQuery(today, last);
  const plansQuery = useRatePlansQuery();
  const roomsQuery = useRoomsQuery();

  const planning = planningQuery.data;
  const todaySummary = planning ? summarizeToday(planning, today) : null;
  const ahead = planning ? summarizeAhead(planning, days) : null;
  const rates =
    planning && ratesQuery.data && plansQuery.data
      ? summarizeRates({ planning, plans: plansQuery.data, rates: ratesQuery.data, days })
      : null;
  const inventory =
    planning && roomsQuery.data ? summarizeInventory(planning, roomsQuery.data) : null;

  const tour = useTour({
    id: "overview",
    steps: OVERVIEW_TOUR,
    userId: session.userId,
    ready: Boolean(planning),
  });

  return {
    isError: planningQuery.isError,
    retry: () => planningQuery.refetch(),
    today: todaySummary && {
      ...todaySummary,
      occupancyLabel: percent(todaySummary.occupancy),
      href: planningHref(today),
    },
    ahead: ahead && {
      ...ahead,
      averageLabel: percent(ahead.averageOccupancy),
      peakLabel: ahead.peak
        ? t("overview.peakLabel", {
            day: dayLabel(ahead.peak.date),
            percent: percent(ahead.peak.occupancy),
          })
        : "—",
      peakHref: ahead.peak ? planningHref(ahead.peak.date) : "/planning",
      revenueLabel: money(ahead.revenueCents, currency, intl),
      bars: ahead.nights.map((night) => ({
        date: night.date,
        height: Math.max(3, Math.round(night.occupancy * 48)),
        full: night.free <= 0,
        label: `${dayLabel(night.date)}: ${percent(night.occupancy)}`,
      })),
    },
    rates: rates && {
      ...rates,
      firstMissingLabel: rates.firstMissing ? dayLabel(rates.firstMissing) : null,
      gaps: rates.gaps.slice(0, 3),
    },
    inventory,
    tour,
  };
};

export type OverviewState = ReturnType<typeof useOverview>;
