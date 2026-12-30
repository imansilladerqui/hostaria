import type { DailyRate, RoomType } from "@hostaria/shared";
import { describe, expect, it } from "vitest";
import {
  buildCalendar,
  bulkNightCount,
  bulkValues,
  CALENDAR_DAYS,
  describePolicy,
  nightRuns,
  occupancyLookup,
  parseBulk,
  parsePolicy,
  policyValues,
} from "./ratesForms";

const PLAN = "1f0d4c7e-6a51-4b7a-9d3e-5a2f8c9b0e11";
const OTHER_PLAN = "2f0d4c7e-6a51-4b7a-9d3e-5a2f8c9b0e12";
const DBL = { id: "3f0d4c7e-6a51-4b7a-9d3e-5a2f8c9b0e13", code: "DBL", active: true } as RoomType;
const OLD = { id: "4f0d4c7e-6a51-4b7a-9d3e-5a2f8c9b0e14", code: "OLD", active: false } as RoomType;

import { createTranslator } from "@/lib/i18n";
import { testMessages } from "@/test/messages";

const t = createTranslator("es", testMessages.es);

describe("describePolicy", () => {
  it.each([
    [
      { freeCancellationDays: 2, penalty: "first_night" },
      "Gratis hasta 2 días antes de la llegada. Después se cobra la primera noche.",
    ],
    [
      { freeCancellationDays: 1, penalty: "full_stay" },
      "Gratis hasta 1 día antes de la llegada. Después se cobra la estancia entera.",
    ],
    [
      { freeCancellationDays: 0, penalty: "first_night" },
      "Gratis hasta el mismo día de llegada. Después se cobra la primera noche.",
    ],
    [
      { freeCancellationDays: null, penalty: "full_stay" },
      "No reembolsable: si cancela, se cobra la estancia entera.",
    ],
  ] as const)("%o → «%s»", (policy, text) => {
    expect(describePolicy(policy, t)).toBe(text);
  });
});

describe("parsePolicy", () => {
  it("no reembolsable se envía como null, aunque quede un número escrito", () => {
    const parsed = parsePolicy(
      {
        ...policyValues(null),
        name: "No reembolsable",
        refundable: false,
      },
      t,
    );
    expect(parsed).toMatchObject({ ok: true, data: { freeCancellationDays: null } });
  });
});

describe("buildCalendar", () => {
  const from = "2027-07-01";
  const rates: DailyRate[] = [
    { ratePlanId: PLAN, roomTypeId: DBL.id, date: "2027-07-01", amountCents: 9500, minStay: 2 },
    {
      ratePlanId: OTHER_PLAN,
      roomTypeId: DBL.id,
      date: "2027-07-02",
      amountCents: 7000,
      minStay: 1,
    },
  ];

  it("una fila por tipo activo y una celda por día", () => {
    const rows = buildCalendar([DBL, OLD], rates, PLAN, from);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.cells).toHaveLength(CALENDAR_DAYS);
  });

  it("solo usa los precios del plan elegido; lo que falta cuenta como sin precio", () => {
    const [row] = buildCalendar([DBL], rates, PLAN, from);
    expect(row?.cells[0]).toEqual({
      date: "2027-07-01",
      amountCents: 9500,
      minStay: 2,
      occupancy: null,
    });
    expect(row?.cells[1]?.amountCents).toBeNull();
    expect(row?.missing).toBe(CALENDAR_DAYS - 1);
  });
});

describe("cambio masivo", () => {
  it("convierte euros a céntimos y valida con el esquema de la API", () => {
    const parsed = parseBulk(
      { ...bulkValues("2027-07-01", "2027-08-31", [DBL.id]), amount: "150,50", weekdays: [5, 6] },
      PLAN,
      t,
    );
    expect(parsed).toMatchObject({
      ok: true,
      data: { amountCents: 15050, weekdays: [5, 6], minStay: 1 },
    });
  });

  it("explica qué falta", () => {
    const parsed = parseBulk(
      { ...bulkValues("2027-07-01", "2027-07-01", []), amount: "gratis" },
      PLAN,
      t,
    );
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.errors.roomTypeIds).toBe("Marca al menos un tipo de habitación");
      expect(parsed.errors.amountCents).toMatch(/precio/);
    }
  });

  it("cuenta las noches × tipos que tocará", () => {
    // Julio 2027: del jueves 1 al miércoles 14 hay 2 viernes y 2 sábados.
    const values = {
      ...bulkValues("2027-07-01", "2027-07-14", [DBL.id, OLD.id]),
      weekdays: [5, 6],
    };
    expect(bulkNightCount(values)).toBe(8);
    expect(bulkNightCount({ ...values, to: "2027-06-30" })).toBe(0);
  });

  it("al abrir desde una celda, propone su precio actual", () => {
    expect(bulkValues("2027-07-01", "2027-07-01", [DBL.id], 9550, 2)).toMatchObject({
      amount: "95,5",
      minStay: "2",
    });
  });
});

describe("nightRuns", () => {
  it("junta noches seguidas con la misma estancia mínima en un tramo", () => {
    const runs = nightRuns([
      { date: "2027-01-03", minStay: 1 },
      { date: "2027-01-01", minStay: 1 },
      { date: "2027-01-02", minStay: 1 },
      { date: "2027-01-05", minStay: 1 },
      { date: "2027-01-06", minStay: 2 },
    ]);
    expect(runs).toEqual([
      { from: "2027-01-01", to: "2027-01-03", minStay: 1 },
      { from: "2027-01-05", to: "2027-01-05", minStay: 1 },
      { from: "2027-01-06", to: "2027-01-06", minStay: 2 },
    ]);
  });
});

describe("occupancyLookup", () => {
  it("calcula la ocupación de cada tipo y noche con los libres del planning", () => {
    const lookup = occupancyLookup({
      from: "2027-01-01",
      to: "2027-01-01",
      reservations: [],
      roomTypes: [
        {
          id: DBL.id,
          code: "DBL",
          name: "Doble",
          rooms: [
            { id: "a", number: "1", floor: 1 },
            { id: "b", number: "2", floor: 1 },
            { id: "c", number: "3", floor: 1 },
            { id: "d", number: "4", floor: 1 },
          ],
          free: [{ date: "2027-01-01", free: 1 }],
        },
      ],
    });
    expect(lookup(DBL.id, "2027-01-01")).toBe(0.75);
    expect(lookup(DBL.id, "2027-01-02")).toBeNull();
  });
});
