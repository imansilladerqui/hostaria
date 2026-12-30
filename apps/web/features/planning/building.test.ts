import type { Planning } from "@hostaria/shared";
import { describe, expect, it } from "vitest";
import {
  buildBuilding,
  buildDays,
  dayStats,
  fitsIn,
  roomStays,
  surname,
  unassignedQueue,
} from "./building";
import type { PlanningReservation } from "./planningReservation";

const DBL = "00000000-0000-4000-8000-000000000001";
const SUI = "00000000-0000-4000-8000-000000000002";
const R101 = "00000000-0000-4000-8000-000000000101";
const R102 = "00000000-0000-4000-8000-000000000102";
const R201 = "00000000-0000-4000-8000-000000000201";
const R301 = "00000000-0000-4000-8000-000000000301";

const reservation = (
  id: string,
  roomId: string | null,
  checkIn: string,
  checkOut: string,
  extra: Partial<PlanningReservation> = {},
): PlanningReservation => ({
  id,
  code: `R-${id}`,
  status: "confirmed",
  source: "direct",
  roomTypeId: DBL,
  roomId,
  checkIn,
  checkOut,
  guestName: `Huésped ${id}`,
  totalCents: 10000,
  ...extra,
});

const planning = (reservations: PlanningReservation[]): Planning => ({
  from: "2026-12-21",
  to: "2027-01-04",
  roomTypes: [
    {
      id: DBL,
      code: "DBL",
      name: "Doble",
      rooms: [
        { id: R102, number: "102", floor: 1 },
        { id: R101, number: "101", floor: 1 },
        { id: R201, number: "201", floor: 2 },
      ],
      free: [
        { date: "2026-12-22", free: 1 },
        { date: "2026-12-23", free: 3 },
      ],
    },
    {
      id: SUI,
      code: "SUI",
      name: "Suite",
      rooms: [{ id: R301, number: "301", floor: null }],
      free: [
        { date: "2026-12-22", free: 1 },
        { date: "2026-12-23", free: 1 },
      ],
    },
  ],
  reservations,
});

const DAY = "2026-12-22";
const tiles = (data: Planning, options: Partial<Parameters<typeof buildBuilding>[0]> = {}) =>
  buildBuilding({
    planning: data,
    day: DAY,
    stripDays: [DAY],
    filter: "all",
    picking: null,
    ...options,
  }).flatMap((floor) => floor.tiles);
const tile = (data: Planning, number: string, options = {}) =>
  tiles(data, options).find((candidate) => candidate.number === number);

describe("buildBuilding", () => {
  it("ordena las plantas de arriba abajo, sin planta al final, y las habitaciones por número", () => {
    const floors = buildBuilding({
      planning: planning([]),
      day: DAY,
      stripDays: [],
      filter: "all",
      picking: null,
    });
    expect(floors.map((floor) => floor.label)).toEqual(["2", "1", null]);
    expect(floors[1]?.tiles.map((item) => item.number)).toEqual(["101", "102"]);
  });

  it("distingue llega, sale, cambio, ocupada y libre", () => {
    const data = planning([
      reservation("a", R101, DAY, "2026-12-25", { guestName: "Laura Gómez" }),
      reservation("b", R102, "2026-12-20", DAY, { guestName: "Ana Ruiz" }),
      reservation("c", R201, "2026-12-19", DAY, { guestName: "Pablo Sanz" }),
      reservation("d", R201, DAY, "2026-12-23", { guestName: "Jonas Müller" }),
      reservation("e", R301, "2026-12-20", "2026-12-24", { roomTypeId: SUI }),
    ]);
    expect(tile(data, "101")).toMatchObject({ kind: "arrive", guest: "Gómez", nights: 3 });
    expect(tile(data, "102")).toMatchObject({ kind: "leave", guest: "Ruiz", reservationId: null });
    expect(tile(data, "201")).toMatchObject({ kind: "swap", guest: "Müller", leaving: "Sanz" });
    expect(tile(data, "301")).toMatchObject({ kind: "stay", checkOut: "2026-12-24" });
    expect(tile(planning([]), "101")?.kind).toBe("free");
  });

  it("no cuenta las canceladas", () => {
    const data = planning([reservation("a", R101, DAY, "2026-12-25", { status: "cancelled" })]);
    expect(tile(data, "101")?.kind).toBe("free");
  });

  it("las rayitas marcan las noches ocupadas, sin la de salida", () => {
    const data = planning([reservation("a", R101, DAY, "2026-12-23")]);
    expect(tile(data, "101", { stripDays: [DAY, "2026-12-23"] })?.strip).toEqual([true, false]);
  });

  it("el filtro «Ocupadas» deja donde alguien duerme esa noche, no las que quedan libres", () => {
    const data = planning([
      reservation("a", R101, DAY, "2026-12-25"),
      reservation("b", R102, "2026-12-20", DAY),
      reservation("e", R301, "2026-12-20", "2026-12-24", { roomTypeId: SUI }),
    ]);
    const matching = tiles(data, { filter: "occupied" }).filter((item) => item.matches);
    expect(matching.map((item) => item.number).sort()).toEqual(["101", "301"]);
  });

  it("el filtro «Libres» incluye las que quedan libres tras una salida", () => {
    const data = planning([reservation("b", R102, "2026-12-20", DAY)]);
    const matching = tiles(data, { filter: "free" }).filter((item) => item.matches);
    expect(matching.map((item) => item.number).sort()).toEqual(["101", "102", "201", "301"]);
  });

  it("al buscar habitación marca dónde cabe la estancia y si es de otro tipo", () => {
    const waiting = reservation("w", null, DAY, "2026-12-24");
    const data = planning([waiting, reservation("x", R102, "2026-12-23", "2026-12-26")]);
    const result = tiles(data, { picking: waiting });
    expect(result.find((item) => item.number === "101")?.candidate).toBe("same");
    expect(result.find((item) => item.number === "102")?.candidate).toBeNull();
    expect(result.find((item) => item.number === "301")?.candidate).toBe("other");
    expect(result.find((item) => item.number === "102")?.matches).toBe(false);
  });

  it("no propone la habitación en la que ya está", () => {
    const moving = reservation("m", R101, DAY, "2026-12-24");
    expect(tile(planning([moving]), "101", { picking: moving })?.candidate).toBeNull();
  });
});

describe("fitsIn", () => {
  it("una salida y una llegada el mismo día no chocan", () => {
    const stay = { id: "n", checkIn: "2026-12-24", checkOut: "2026-12-26" };
    expect(fitsIn([reservation("a", R101, DAY, "2026-12-24")], stay)).toBe(true);
    expect(fitsIn([reservation("a", R101, DAY, "2026-12-25")], stay)).toBe(false);
  });
});

describe("cifras del día", () => {
  it("suma los libres de todos los tipos y calcula la ocupación", () => {
    expect(buildDays(planning([]), [DAY])).toEqual([{ date: DAY, free: 2, occupancy: 0.5 }]);
  });

  it("cuenta llegadas y salidas", () => {
    const data = planning([
      reservation("a", R101, DAY, "2026-12-25"),
      reservation("b", null, DAY, "2026-12-23"),
      reservation("c", R102, "2026-12-20", DAY),
    ]);
    expect(dayStats(data, DAY)).toEqual({ arrivals: 2, departures: 1, free: 2 });
  });
});

describe("unassignedQueue y roomStays", () => {
  it("la cola tiene las confirmadas sin habitación que no han terminado, por llegada", () => {
    const data = planning([
      reservation("late", null, "2026-12-24", "2026-12-25"),
      reservation("soon", null, DAY, "2026-12-23"),
      reservation("gone", null, "2026-12-20", DAY),
      reservation("in", null, "2026-12-21", "2026-12-23", { status: "checked_in" }),
    ]);
    expect(unassignedQueue(data, DAY).map((item) => item.id)).toEqual(["soon", "late"]);
  });

  it("roomStays lista las reservas de una habitación y si se pueden mover", () => {
    const data = planning([
      reservation("b", R101, "2026-12-24", "2026-12-25"),
      reservation("a", R101, "2026-12-20", DAY, { status: "checked_out" }),
    ]);
    expect(roomStays(data, R101).map((item) => [item.reservation.id, item.movable])).toEqual([
      ["a", false],
      ["b", true],
    ]);
  });
});

describe("surname", () => {
  it("se queda con el apellido o con el nombre si solo hay uno", () => {
    expect(surname("Laura Gómez Pérez")).toBe("Gómez Pérez");
    expect(surname("Cher")).toBe("Cher");
  });
});
