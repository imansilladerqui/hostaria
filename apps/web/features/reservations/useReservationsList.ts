import { addDays, type IsoDate, type Reservation, todayIn } from "@hostaria/shared";
import { useState } from "react";
import { stayHref } from "@/features/planning/planningLink";
import { sourceLabel } from "@/features/planning/planningReservation";
import { useHotelQuery } from "@/features/planning/usePlanningQuery";
import { useSession } from "@/features/session/useSession";
import { RESERVATIONS_TOUR, stepsFor } from "@/features/tour/tourSteps";
import { useTour } from "@/features/tour/useTour";
import { money } from "@/lib/form";
import type { TranslationKey } from "@/lib/i18n";
import { useTranslation } from "@/lib/useTranslation";
import { STATUS_KEYS, STATUS_TONES } from "./reservationDetail";
import { todayLanes, UPCOMING_DAYS, upcomingDays } from "./reservationsDay";
import { filterReservations, type StatusFilter } from "./reservationsList";
import { useRoomsQuery, useRoomTypesQuery } from "./useNewReservationQuery";
import { useReservationsQuery } from "./useReservationQuery";

/** La API acepta como mucho 92 días por consulta; un mes se lee bien de un vistazo. */
const LIST_DAYS = 31;

type ReservationsMode = "today" | "upcoming" | "all";

const MODES: { id: ReservationsMode; label: TranslationKey }[] = [
  { id: "today", label: "reservations.mode.today" },
  { id: "upcoming", label: "reservations.mode.upcoming" },
  { id: "all", label: "reservations.mode.all" },
];

const utc = (date: IsoDate) => new Date(`${date}T00:00:00Z`);

/**
 * Capa 2 · Reservas. Tres maneras de mirar lo mismo:
 * - Hoy: quién llega, quién está y quién se va (lo que recepción hace ahora).
 * - Próximos días: lo mismo, día a día, para prepararse.
 * - Todas: la lista con filtros, para buscar por fechas o estado.
 */
export const useReservationsList = () => {
  const session = useSession();
  const { t, intl } = useTranslation();
  const dayLabel = new Intl.DateTimeFormat(intl, {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const shortDate = new Intl.DateTimeFormat(intl, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const hotel = useHotelQuery();
  const today = todayIn(hotel.data?.timezone ?? "Europe/Madrid");
  const [mode, setMode] = useState<ReservationsMode>("today");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("open");

  // Hoy y Próximos días: desde ayer (para ver quién sale hoy) hasta dentro de 6 días.
  const near = useReservationsQuery(addDays(today, -1), addDays(today, UPCOMING_DAYS), {
    enabled: hotel.isSuccess && mode !== "all",
  });

  // Todas: un mes a partir de la fecha elegida.
  const [chosenFrom, setFrom] = useState<IsoDate | null>(null);
  const from = chosenFrom ?? today;
  const to = addDays(from, LIST_DAYS - 1);
  const month = useReservationsQuery(from, to, { enabled: hotel.isSuccess && mode === "all" });

  const types = useRoomTypesQuery();
  const rooms = useRoomsQuery();
  const typeCode = new Map((types.data ?? []).map((type) => [type.id, type.code]));
  const roomNumber = new Map((rooms.data ?? []).map((room) => [room.id, room.number]));
  const fmt = (cents: number) => money(cents, hotel.data?.currency, intl);

  const describe = (reservation: Reservation) => ({
    ...reservation,
    statusLabel: t(STATUS_KEYS[reservation.status]),
    statusTone: STATUS_TONES[reservation.status],
    source: sourceLabel(reservation.source, t),
    roomNumber: reservation.roomId ? (roomNumber.get(reservation.roomId) ?? "?") : null,
    typeCode: typeCode.get(reservation.roomTypeId) ?? "",
    room: `${reservation.roomId ? (roomNumber.get(reservation.roomId) ?? "?") : t("reservations.unassigned")} · ${typeCode.get(reservation.roomTypeId) ?? ""}`,
    stay: `${shortDate.format(utc(reservation.checkIn))} → ${shortDate.format(utc(reservation.checkOut))} · ${t("planning.nights", { count: reservation.nights })}`,
    people: t("reservations.people", { count: reservation.adults + reservation.children }),
    total: fmt(reservation.totalCents),
    /** Abre el Planning en su día (hoy si ya está alojada), con su habitación a la vista. */
    planningHref: stayHref(reservation, today),
  });

  const nearList = filterReservations(near.data ?? [], search, "all");
  const lanes = todayLanes(nearList, today);

  const tour = useTour({
    id: "reservations",
    steps: stepsFor(RESERVATIONS_TOUR, session.canEditReservations),
    userId: session.userId,
    ready: near.isSuccess && !session.isPending,
  });

  return {
    today,
    tour,
    mode,
    modes: MODES.map((option) => ({
      ...option,
      label: t(option.label),
      active: option.id === mode,
    })),
    setMode,
    search,
    setSearch,

    loading: mode === "all" ? month.isPending : near.isPending,
    refreshing:
      mode === "all" ? month.isFetching && !month.isPending : near.isFetching && !near.isPending,

    lanes: [
      {
        id: "arrivals",
        title: t("reservations.lane.arrivals"),
        tone: "arrive",
        items: lanes.arrivals.map(describe),
      },
      {
        id: "staying",
        title: t("reservations.lane.staying"),
        tone: "stay",
        items: lanes.staying.map(describe),
      },
      {
        id: "departures",
        title: t("reservations.lane.departures"),
        tone: "leave",
        items: lanes.departures.map(describe),
      },
    ] as const,
    upcoming: upcomingDays(nearList, today)
      .filter((day) => day.movements.length > 0)
      .map((day) => ({
        date: day.date,
        label: dayLabel.format(utc(day.date)),
        summary: `${t("reservations.arrive", { count: day.arrivals })} · ${t("reservations.leave", { count: day.departures })}`,
        movements: day.movements.map(({ kind, reservation }) => ({
          kind,
          ...describe(reservation),
        })),
      })),

    all: {
      from,
      to,
      setFrom: (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && setFrom(date),
      previous: () => setFrom(addDays(from, -LIST_DAYS)),
      next: () => setFrom(addDays(from, LIST_DAYS)),
      goToday: () => setFrom(null),
      status,
      setStatus,
      rows: filterReservations(month.data ?? [], search, status).map(describe),
      total: month.data?.length ?? 0,
    },
  };
};

export type ReservationsListState = ReturnType<typeof useReservationsList>;
