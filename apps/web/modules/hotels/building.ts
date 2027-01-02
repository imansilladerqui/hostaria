import type { RoomKind, StripDay } from "@hostaria/design-system";
import { locale } from "@/lib/locale";
import { type Booking, type Desk, isLive, isOff } from "./desk";

/** The hotel seen as a building on one day: what happens in each room. No React here. */

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

type Room = Desk["rooms"][number];

/** The floor the room says, or the one its number suggests: 204 is on the second. */
export const floorOf = (room: Room) =>
  room.floor ?? (/^\d{3,}$/.test(room.number) ? Math.floor(Number(room.number) / 100) : null);

const nightsIn = (booking: Booking, date: string) =>
  booking.checkIn <= date && booking.checkOut > date;

/** A guest who left, or a cancelled stay, holds no room from today on. */
const holds = (booking: Booking, date: string, today: string) =>
  !isOff(booking.status) &&
  !(booking.status === "checked_out" && date >= today) &&
  nightsIn(booking, date);

/** Still in the house past their day: the room is not free until they check out. */
const overdue = (booking: Booking, date: string, today: string) =>
  booking.status === "checked_in" && date === today && booking.checkOut < today;

export const roomOnDay = (roomId: string, date: string, { bookings, today }: Desk) => {
  const own = bookings.filter((booking) => booking.roomId === roomId);
  const occupant = own.find((booking) => holds(booking, date, today));
  const leaver = own.find(
    (booking) =>
      !isOff(booking.status) && (booking.checkOut === date || overdue(booking, date, today)),
  );
  const kind: RoomKind = occupant
    ? leaver
      ? "swap"
      : occupant.checkIn === date
        ? "arrive"
        : "stay"
    : leaver
      ? "leave"
      : "free";
  return { kind, occupant, leaver };
};

/** Is someone sleeping there that night? A room only being left is free. */
export const isTaken = (kind: RoomKind) => kind !== "free" && kind !== "leave";

export const stripDays = (start: string, desk: Desk, length = 14): StripDay[] =>
  Array.from({ length }, (_, index) => {
    const date = addDays(start, index);
    const taken = desk.rooms.filter((room) => isTaken(roomOnDay(room.id, date, desk).kind)).length;
    const at = new Date(date);
    const format = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale(), { ...options, timeZone: "UTC" }).format(at);
    return {
      date,
      label: `${format({ weekday: "short" })} ${at.getUTCDate()}`,
      longLabel: format({ weekday: "long", day: "numeric", month: "long" }),
      weekend: at.getUTCDay() % 6 === 0,
      occupancy: desk.rooms.length ? taken / desk.rooms.length : 0,
      free: desk.rooms.length - taken,
    };
  });

/** Rooms grouped by floor, lowest first; those without one go last. */
export const floors = <T extends Room>(rooms: T[]) => {
  const byFloor = new Map<number | null, T[]>();
  for (const room of rooms) {
    const floor = floorOf(room);
    byFloor.set(floor, [...(byFloor.get(floor) ?? []), room]);
  }
  return [...byFloor]
    .sort(([a], [b]) => (a ?? Number.POSITIVE_INFINITY) - (b ?? Number.POSITIVE_INFINITY))
    .map(([floor, own]) => ({
      floor,
      rooms: own.sort((a, b) => a.number.localeCompare(b.number, "en", { numeric: true })),
    }));
};

/** Whether a stay can be moved into a room: another one, free all its nights. */
export const fits = (roomId: string, stay: Booking, { bookings }: Desk) =>
  roomId !== stay.roomId &&
  !bookings.some(
    (other) =>
      other.roomId === roomId &&
      isLive(other.status) &&
      other.checkIn < stay.checkOut &&
      other.checkOut > stay.checkIn,
  );
