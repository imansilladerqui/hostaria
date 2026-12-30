import { addDays, type IsoDate, type Planning } from "@hostaria/shared";
import { isMovable, type PlanningReservation } from "./planningReservation";

/**
 * La vista «Edificio» en funciones puras: el hotel por plantas, cada habitación una tarjeta
 * con lo que pasa en ella el día elegido. Sin React ni DOM.
 *
 * Usa los mismos datos de `GET /planning` que la tabla: solo cambia cómo se dibujan.
 * Se pide desde AYER para ver quién sale hoy (una reserva que sale hoy terminó anoche).
 */

/** Qué pasa en una habitación un día concreto. */
export type TileKind = "arrive" | "leave" | "swap" | "stay" | "free";

export type BuildingFilter = "all" | "occupied" | "free";

export type Tile = {
  roomId: string;
  roomTypeId: string;
  number: string;
  typeCode: string;
  floor: number | null;
  kind: TileKind;
  /** Quien duerme esa noche (o quien sale, si la habitación queda libre). */
  guest: string | null;
  /** En un cambio: quien sale ese mismo día. */
  leaving: string | null;
  /** La reserva que ocupa esa noche. */
  reservationId: string | null;
  nights: number | null;
  checkOut: IsoDate | null;
  /** Ocupada o no en cada día de la franja: las rayitas de la tarjeta. */
  strip: boolean[];
  /** Al elegir habitación para una reserva: ¿cabe aquí? «other» = cabe, pero es de otro tipo. */
  candidate: "same" | "other" | null;
  matches: boolean;
};

/** `label` null: habitaciones sin planta (la vista lo traduce). */
type Floor = { key: string; label: string | null; occupied: number; tiles: Tile[] };

export type BuildingDay = {
  date: IsoDate;
  free: number;
  /** 0–1, ocupación de esa noche (las reservas sin habitación también ocupan). */
  occupancy: number;
};

const live = (planning: Planning) =>
  planning.reservations.filter((reservation) => reservation.status !== "cancelled");

/** ¿Duerme alguien en la habitación esa noche? La noche de salida no cuenta: [llegada, salida). */
const sleepsOn = (reservation: PlanningReservation, date: IsoDate) =>
  reservation.checkIn <= date && reservation.checkOut > date;

const nightsOf = (reservation: PlanningReservation) => {
  let nights = 0;
  for (let date = reservation.checkIn; date < reservation.checkOut; date = addDays(date, 1))
    nights++;
  return nights;
};

/** Apellido para la tarjeta: «Laura Gómez» → «Gómez». */
export const surname = (guestName: string) => {
  const parts = guestName.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(1).join(" ") : guestName;
};

const tileKind = (
  occupant: PlanningReservation | null,
  leaver: PlanningReservation | null,
): TileKind => {
  if (occupant && leaver) return "swap";
  if (occupant) return "stay";
  if (leaver) return "leave";
  return "free";
};

/** ¿Está la habitación libre todas las noches de esa estancia? (sin contar la propia reserva) */
export const fitsIn = (
  roomReservations: PlanningReservation[],
  stay: Pick<PlanningReservation, "id" | "checkIn" | "checkOut">,
) =>
  !roomReservations.some(
    (other) =>
      other.id !== stay.id && other.checkIn < stay.checkOut && other.checkOut > stay.checkIn,
  );

/** Alguien duerme ahí esa noche. La que solo tiene salida queda libre. */
const isOccupied = (kind: TileKind) => kind !== "free" && kind !== "leave";

const matchesFilter = (kind: TileKind, filter: BuildingFilter) => {
  if (filter === "occupied") return isOccupied(kind);
  if (filter === "free") return !isOccupied(kind);
  return true;
};

export const buildBuilding = ({
  planning,
  day,
  stripDays,
  filter,
  picking,
}: {
  planning: Planning;
  day: IsoDate;
  stripDays: IsoDate[];
  filter: BuildingFilter;
  /** La reserva a la que se está buscando habitación, si hay una. */
  picking: PlanningReservation | null;
}): Floor[] => {
  const reservations = live(planning);
  const byRoom = Map.groupBy(
    reservations.filter((reservation) => reservation.roomId !== null),
    (reservation) => reservation.roomId as string,
  );

  const tiles: Tile[] = planning.roomTypes.flatMap((type) =>
    type.rooms.map((room) => {
      const own = byRoom.get(room.id) ?? [];
      const occupant = own.find((reservation) => sleepsOn(reservation, day)) ?? null;
      const leaver = own.find((reservation) => reservation.checkOut === day) ?? null;
      // Llega ese día y nadie sale: «arrive». Llega y alguien sale: «swap».
      let kind: TileKind = tileKind(occupant, leaver);
      if (kind === "stay" && occupant?.checkIn === day) kind = "arrive";
      const shown = occupant ?? leaver;
      const candidate =
        picking && picking.roomId !== room.id && fitsIn(own, picking)
          ? picking.roomTypeId === type.id
            ? "same"
            : "other"
          : null;
      return {
        roomId: room.id,
        roomTypeId: type.id,
        number: room.number,
        typeCode: type.code,
        floor: room.floor,
        kind,
        guest: shown ? surname(shown.guestName) : null,
        leaving: kind === "swap" && leaver ? surname(leaver.guestName) : null,
        reservationId: occupant?.id ?? null,
        nights: occupant ? nightsOf(occupant) : null,
        checkOut: occupant?.checkOut ?? null,
        strip: stripDays.map((date) => own.some((reservation) => sleepsOn(reservation, date))),
        candidate,
        matches: picking ? candidate !== null : matchesFilter(kind, filter),
      };
    }),
  );

  // Las plantas de arriba abajo, como se ve un edificio; sin planta, al final.
  const floors = Map.groupBy(tiles, (tile) => tile.floor);
  return [...floors.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : b - a))
    .map(([floor, floorTiles]) => ({
      key: floor === null ? "none" : String(floor),
      label: floor === null ? null : String(floor),
      occupied: floorTiles.filter((tile) => isOccupied(tile.kind)).length,
      tiles: floorTiles.sort((a, b) => a.number.localeCompare(b.number, "es", { numeric: true })),
    }));
};

/** La franja de días: ocupación y habitaciones libres por noche, calculadas por el servidor. */
export const buildDays = (planning: Planning, stripDays: IsoDate[]): BuildingDay[] => {
  const rooms = planning.roomTypes.reduce((total, type) => total + type.rooms.length, 0);
  return stripDays.map((date) => {
    const free = planning.roomTypes.reduce(
      (total, type) => total + (type.free.find((night) => night.date === date)?.free ?? 0),
      0,
    );
    return {
      date,
      free: Math.max(0, free),
      occupancy: rooms === 0 ? 0 : Math.min(1, Math.max(0, (rooms - free) / rooms)),
    };
  });
};

/** Llegadas, salidas y libres del día elegido. */
export const dayStats = (planning: Planning, day: IsoDate) => {
  const reservations = live(planning);
  return {
    arrivals: reservations.filter((reservation) => reservation.checkIn === day).length,
    departures: reservations.filter((reservation) => reservation.checkOut === day).length,
    free: buildDays(planning, [day])[0]?.free ?? 0,
  };
};

/** Las reservas que esperan habitación y aún no han terminado, por orden de llegada. */
export const unassignedQueue = (planning: Planning, day: IsoDate) =>
  live(planning)
    .filter(
      (reservation) =>
        reservation.roomId === null &&
        reservation.status === "confirmed" &&
        reservation.checkOut > day,
    )
    .sort((a, b) => a.checkIn.localeCompare(b.checkIn));

/** Lo que tiene una habitación en el rango pedido, para el panel lateral. */
export const roomStays = (planning: Planning, roomId: string) =>
  live(planning)
    .filter((reservation) => reservation.roomId === roomId)
    .sort((a, b) => a.checkIn.localeCompare(b.checkIn))
    .map((reservation) => ({ reservation, movable: isMovable(reservation) }));
