import type { DailyRate, IsoDate, Planning } from "@hostaria/shared";
import { describe, expect, it } from "vitest";
import {
  priceBatches,
  proposalFingerprint,
  proposeAssignments,
  proposeDemandPrices,
  proposePriceGaps,
  undoBatches,
} from "./proposals";

const TODAY = "2026-12-22";
const DBL = "00000000-0000-4000-8000-000000000001";
const PLAN = "00000000-0000-4000-8000-0000000000aa";

const reservation = (
  id: string,
  checkIn: string,
  checkOut: string,
  roomId: string | null,
): Planning["reservations"][number] => ({
  id,
  code: id,
  status: "confirmed",
  source: "direct",
  roomTypeId: DBL,
  roomId,
  checkIn,
  checkOut,
  guestName: id,
  totalCents: 10000,
});

const planning = (reservations: Planning["reservations"], free = 1): Planning => ({
  from: TODAY,
  to: "2026-12-31",
  roomTypes: [
    {
      id: DBL,
      code: "DBL",
      name: "Doble",
      rooms: [
        { id: "101", number: "101", floor: 1 },
        { id: "102", number: "102", floor: 1 },
      ],
      free: [{ date: TODAY, free }],
    },
  ],
  reservations,
});

describe("proposeAssignments", () => {
  it("da a cada llegada sin habitación una de su tipo libre todas sus noches", () => {
    const result = proposeAssignments(
      planning([
        reservation("ocupa-101", "2026-12-20", "2026-12-24", "101"),
        reservation("sin", "2026-12-22", "2026-12-25", null),
      ]),
      TODAY,
    );
    expect(result).toEqual([expect.objectContaining({ reservationId: "sin", roomNumber: "102" })]);
  });

  it("no da la misma habitación a dos reservas que se solapan", () => {
    const result = proposeAssignments(
      planning([
        reservation("a", "2026-12-22", "2026-12-24", null),
        reservation("b", "2026-12-23", "2026-12-25", null),
        reservation("c", "2026-12-23", "2026-12-26", null),
      ]),
      TODAY,
    );
    expect(result.map((item) => [item.reservationId, item.roomNumber])).toEqual([
      ["a", "101"],
      ["b", "102"],
    ]);
  });

  it("ignora llegadas fuera de los próximos 7 días", () => {
    expect(
      proposeAssignments(planning([reservation("lejos", "2026-12-30", "2027-01-02", null)]), TODAY),
    ).toEqual([]);
  });
});

const rate = (date: string, amountCents: number): DailyRate => ({
  ratePlanId: PLAN,
  roomTypeId: DBL,
  date,
  amountCents,
  minStay: 1,
});
const catalog = {
  plans: [{ id: PLAN, code: "FLEX", active: true }],
  types: [{ id: DBL, code: "DBL", active: true }],
};

describe("proposePriceGaps", () => {
  it("repite el precio de la misma noche de la semana anterior", () => {
    const gaps = proposePriceGaps(
      [rate("2026-12-15", 8000), rate("2026-12-22", 9000)],
      catalog,
      TODAY,
    );
    // El 29 no tiene precio: el 22 (una semana antes) sí.
    expect(gaps.find((gap) => gap.date === "2026-12-29")).toMatchObject({ toCents: 9000 });
    // El 22 ya tiene precio: no se propone nada para él.
    expect(gaps.find((gap) => gap.date === "2026-12-22")).toBeUndefined();
  });

  it("si no hay ninguna referencia en cuatro semanas, no inventa", () => {
    expect(proposePriceGaps([], catalog, TODAY)).toEqual([]);
  });
});

describe("proposeDemandPrices", () => {
  it("sube un 10 % las noches casi llenas que aún tienen sitio", () => {
    const busy = planning([], 1);
    busy.roomTypes[0]?.rooms.push(
      ...Array.from({ length: 8 }, (_, index) => ({
        id: `r${index}`,
        number: `r${index}`,
        floor: 1,
      })),
    );
    const changes = proposeDemandPrices(busy, [rate(TODAY, 10450)], catalog, TODAY);
    expect(changes).toEqual([
      expect.objectContaining({ date: TODAY, fromCents: 10450, toCents: 11500 }),
    ]);
  });

  it("no toca noches llenas: ya no queda nada que vender", () => {
    expect(proposeDemandPrices(planning([], 0), [rate(TODAY, 10000)], catalog, TODAY)).toEqual([]);
  });
});

describe("priceBatches", () => {
  it("agrupa por importe en tramos seguidos, y deshacer devuelve el precio anterior", () => {
    const changes = [
      {
        ratePlanId: PLAN,
        roomTypeId: DBL,
        date: "2026-12-22",
        minStay: 1,
        fromCents: 100,
        toCents: 200,
      },
      {
        ratePlanId: PLAN,
        roomTypeId: DBL,
        date: "2026-12-23",
        minStay: 1,
        fromCents: 100,
        toCents: 200,
      },
      {
        ratePlanId: PLAN,
        roomTypeId: DBL,
        date: "2026-12-25",
        minStay: 1,
        fromCents: 150,
        toCents: 200,
      },
    ];
    expect(priceBatches(changes)).toEqual([
      {
        ratePlanId: PLAN,
        roomTypeId: DBL,
        amountCents: 200,
        runs: [
          { from: "2026-12-22", to: "2026-12-23", minStay: 1 },
          { from: "2026-12-25", to: "2026-12-25", minStay: 1 },
        ],
      },
    ]);
    expect(
      undoBatches(changes)
        .map((batch) => batch.amountCents)
        .sort(),
    ).toEqual([100, 150]);
  });
});

describe("descartar se recuerda mientras la propuesta sea la misma", () => {
  const night = (date: string, toCents: number) => ({
    ratePlanId: "plan",
    roomTypeId: "type",
    date: date as IsoDate,
    minStay: 1,
    fromCents: null,
    toCents,
  });

  it("el orden no cuenta; un precio o una noche distintos, sí", () => {
    const base = proposalFingerprint([night("2027-01-02", 9000), night("2027-01-01", 9000)]);
    expect(proposalFingerprint([night("2027-01-01", 9000), night("2027-01-02", 9000)])).toBe(base);
    expect(proposalFingerprint([night("2027-01-01", 9000), night("2027-01-02", 9500)])).not.toBe(
      base,
    );
    expect(proposalFingerprint([night("2027-01-01", 9000)])).not.toBe(base);
  });

  it("una reserva más sin habitación es otra propuesta", () => {
    const stay = {
      reservationId: "r1",
      code: "R-0001",
      guestName: "Ana",
      typeCode: "DBL",
      checkIn: "2027-01-01" as IsoDate,
      checkOut: "2027-01-03" as IsoDate,
      roomId: "room1",
      roomNumber: "101",
    };
    const one = proposalFingerprint([stay]);
    expect(proposalFingerprint([stay, { ...stay, reservationId: "r2", roomId: "room2" }])).not.toBe(
      one,
    );
  });
});
