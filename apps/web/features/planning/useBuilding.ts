import { addDays, eachDate, type IsoDate, todayIn } from "@hostaria/shared";
import { useEffect, useMemo, useState } from "react";
import type { NewReservationStart } from "@/features/reservations/useNewReservation";
import { useSession } from "@/features/session/useSession";
import { PLANNING_TOUR, stepsFor } from "@/features/tour/tourSteps";
import { useTour } from "@/features/tour/useTour";
import { useTranslation } from "@/lib/useTranslation";
import {
  type BuildingFilter,
  buildBuilding,
  buildDays,
  dayStats,
  roomStays,
  type Tile,
  unassignedQueue,
} from "./building";
import { readPlanningLink } from "./planningLink";
import { sourceLabel } from "./planningReservation";
import { useHotelQuery, useMoveReservation, usePlanningQuery } from "./usePlanningQuery";

const BUILDING_DAYS = 14;

const asUtc = (date: IsoDate) => new Date(`${date}T00:00:00Z`);

/**
 * Capa 2 · la vista «Edificio»: qué día se mira, qué se filtra, qué habitación está abierta
 * y, si se está buscando habitación para una reserva, cuál.
 */
export const useBuilding = ({
  onNewReservation,
}: {
  onNewReservation: (start: NewReservationStart) => void;
}) => {
  const hotel = useHotelQuery();
  const session = useSession();
  const { t, intl } = useTranslation();
  // Las fechas en el idioma de la persona: «mar 22» / «Tue 22», «22 dic» / «22 Dec».
  // Un solo objeto memorizado por idioma: crear un Intl.DateTimeFormat cuesta.
  const dates = useMemo(() => {
    const weekday = new Intl.DateTimeFormat(intl, { weekday: "short", timeZone: "UTC" });
    const long = new Intl.DateTimeFormat(intl, {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    });
    const short = new Intl.DateTimeFormat(intl, {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
    return {
      weekday: (date: IsoDate) => weekday.format(asUtc(date)).replace(".", ""),
      long: (date: IsoDate) => long.format(asUtc(date)),
      short: (date: IsoDate) => short.format(asUtc(date)).replace(".", ""),
    };
  }, [intl]);
  const shortDate = dates.short;
  const canEdit = session.canEditReservations;
  const today = todayIn(hotel.data?.timezone ?? "Europe/Madrid");

  const [start, setStart] = useState<IsoDate>(today);
  const [day, setDay] = useState<IsoDate>(today);
  const [filter, setFilter] = useState<BuildingFilter>("all");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [pickingId, setPickingId] = useState<string | null>(null);

  // Se pide desde la víspera: así se sabe quién sale el primer día de la franja.
  const from = addDays(start, -1);
  const to = addDays(start, BUILDING_DAYS - 1);
  const stripDays = useMemo(() => eachDate(start, to), [start, to]);
  const query = usePlanningQuery(from, to);
  const moveMutation = useMoveReservation();
  const planning = query.data;

  const picking =
    (pickingId && planning?.reservations.find((item) => item.id === pickingId)) || null;

  const floors = useMemo(
    () => (planning ? buildBuilding({ planning, day, stripDays, filter, picking }) : []),
    [planning, day, stripDays, filter, picking],
  );
  const days = useMemo(
    () =>
      planning
        ? buildDays(planning, stripDays).map((item) => ({
            ...item,
            label: item.date === today ? t("common.today") : dates.weekday(item.date),
            number: Number(item.date.slice(8)),
            isToday: item.date === today,
            isSelected: item.date === day,
            isWeekend: [0, 6].includes(asUtc(item.date).getUTCDay()),
            full: item.free === 0,
            fewLeft: item.free <= 2,
            longLabel: t("planning.dayLong", {
              date: dates.long(item.date),
              free: t("planning.free", { count: item.free }),
            }),
          }))
        : [],
    [planning, stripDays, today, day, dates.long, t, dates.weekday],
  );

  /*
   * Si se llega con un enlace (`/planning?day=…&room=…`, desde una reserva o el Resumen), el
   * edificio se abre en ese día con esa habitación. Se lee al montar: la URL solo existe en el
   * navegador, y así la página no necesita un límite de Suspense para prerenderizarse.
   */
  useEffect(() => {
    const link = readPlanningLink(window.location.search);
    if (link.day) {
      setStart(link.day);
      setDay(link.day);
    }
    if (link.roomId) setRoomId(link.roomId);
  }, []);

  // Esc cancela la búsqueda de habitación, igual que en el arrastre de la tabla.
  useEffect(() => {
    if (!pickingId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPickingId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickingId]);

  const tour = useTour({
    id: "planning",
    steps: stepsFor(PLANNING_TOUR, canEdit),
    userId: session.userId ?? null,
    ready: Boolean(planning),
  });

  const assign = (tile: Tile) => {
    if (!picking || !tile.candidate) return;
    // El snackbar lo pone el MutationCache global; si el tipo cambia, la API recalcula el precio.
    moveMutation.mutate({
      id: picking.id,
      move:
        tile.roomTypeId === picking.roomTypeId
          ? { roomId: tile.roomId }
          : { roomTypeId: tile.roomTypeId, roomId: tile.roomId },
      from,
      to,
    });
    setPickingId(null);
    setRoomId(tile.roomId);
  };

  const room = useMemo(() => {
    if (!planning || !roomId) return null;
    const type = planning.roomTypes.find((item) => item.rooms.some((r) => r.id === roomId));
    const info = type?.rooms.find((item) => item.id === roomId);
    if (!type || !info) return null;
    const tile = floors.flatMap((floor) => floor.tiles).find((item) => item.roomId === roomId);
    return {
      id: roomId,
      number: info.number,
      typeName: type.name,
      floor: info.floor,
      freeTonight: tile ? tile.kind === "free" || tile.kind === "leave" : false,
      stays: roomStays(planning, roomId).map(({ reservation, movable }) => ({
        id: reservation.id,
        code: reservation.code,
        guestName: reservation.guestName,
        status: reservation.status,
        range: `${shortDate(reservation.checkIn)} → ${shortDate(reservation.checkOut)}`,
        canMove: canEdit && movable,
      })),
      newHere: () =>
        onNewReservation({
          checkIn: day,
          checkOut: addDays(day, 1),
          roomTypeId: type.id,
          roomId,
        }),
    };
  }, [planning, roomId, floors, canEdit, day, onNewReservation, shortDate]);

  const queue = planning
    ? unassignedQueue(planning, day).map((reservation) => {
        const type = planning.roomTypes.find((item) => item.id === reservation.roomTypeId);
        let nights = 0;
        for (let date = reservation.checkIn; date < reservation.checkOut; date = addDays(date, 1))
          nights++;
        return {
          id: reservation.id,
          guestName: reservation.guestName,
          typeCode: type?.code ?? "",
          source: sourceLabel(reservation.source, t),
          when: `${
            reservation.checkIn === today
              ? t("planning.arrivesToday")
              : t("planning.arrivesOn", { date: shortDate(reservation.checkIn) })
          } · ${t("planning.nights", { count: nights })}`,
          isPicking: reservation.id === pickingId,
        };
      })
    : [];

  const shiftWindow = (delta: number) => {
    const next = addDays(start, delta);
    setStart(next);
    setDay(next);
  };

  return {
    isPending: query.isPending,
    isError: query.isError,
    retry: () => query.refetch(),
    canEdit,
    title:
      day === today
        ? t("planning.todayTitle", { date: dates.long(day) })
        : dates.long(day).replace(/^./, (letter) => letter.toUpperCase()),
    rangeLabel: `${shortDate(start)} – ${shortDate(to)}`,
    days,
    selectDay: (date: IsoDate) => setDay(date),
    previousWindow: () => shiftWindow(-7),
    nextWindow: () => shiftWindow(7),
    goToToday: () => {
      setStart(today);
      setDay(today);
    },
    isToday: start === today && day === today,
    filter,
    setFilter,
    floors,
    stats: planning ? dayStats(planning, day) : null,
    room,
    selectedRoomId: roomId,
    closeRoom: () => setRoomId(null),
    pressTile: (tile: Tile) => {
      if (picking) assign(tile);
      else setRoomId((current) => (current === tile.roomId ? null : tile.roomId));
    },
    queue,
    picking: picking
      ? {
          guestName: picking.guestName,
          code: picking.code,
          range: `${shortDate(picking.checkIn)} → ${shortDate(picking.checkOut)}`,
        }
      : null,
    /** Empieza a buscar habitación para una reserva: las que caben se iluminan. */
    pick: (id: string) => {
      if (!canEdit) return;
      if (pickingId === id) return setPickingId(null);
      setPickingId(id);
      // El edificio salta al día de llegada: es el día que importa para elegir habitación.
      const checkIn = planning?.reservations.find((item) => item.id === id)?.checkIn;
      if (checkIn && stripDays.includes(checkIn)) setDay(checkIn);
    },
    cancelPick: () => setPickingId(null),
    tour,
  };
};

export type BuildingState = ReturnType<typeof useBuilding>;
