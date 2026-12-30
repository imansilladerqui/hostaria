import type { DailyRate, RoomType } from "@hostaria/shared";
import { describe, expect, it } from "vitest";
import {
  capacityProblem,
  emptyReservation,
  type NewReservationValues,
  previewQuote,
  roomsOfType,
  toPayload,
  updateValues,
} from "./newReservation";

const TYPE = "00000000-0000-4000-8000-000000000001";
const OTHER_TYPE = "00000000-0000-4000-8000-000000000002";
const PLAN = "00000000-0000-4000-8000-0000000000aa";
const ROOM = "00000000-0000-4000-8000-000000000101";

const filled = (overrides: Partial<NewReservationValues> = {}): NewReservationValues => ({
  ...emptyReservation("2027-03-10", "2027-03-12"),
  roomTypeId: TYPE,
  ratePlanId: PLAN,
  guestName: "Ada Lovelace",
  ...overrides,
});

const rate = (date: string, amountCents: number, minStay = 1, roomTypeId = TYPE): DailyRate => ({
  ratePlanId: PLAN,
  roomTypeId,
  date,
  amountCents,
  minStay,
});

import { createTranslator } from "@/lib/i18n";
import { testMessages } from "@/test/messages";

const t = createTranslator("es", testMessages.es);

describe("de formulario a petición", () => {
  it("manda null en los opcionales vacíos y aplica los valores por defecto", () => {
    const parsed = toPayload(filled({ guestEmail: "  ", roomId: "" }), t);
    expect(parsed).toMatchObject({
      ok: true,
      data: { roomId: null, guestEmail: null, guestPhone: null, source: "direct", children: 0 },
    });
  });

  it("normaliza el email como el backend", () => {
    expect(toPayload(filled({ guestEmail: "ADA@Example.TEST" }), t)).toMatchObject({
      data: { guestEmail: "ada@example.test" },
    });
  });

  it("explica cada error en el idioma de recepción", () => {
    const parsed = toPayload(
      filled({
        roomTypeId: "",
        guestName: "A",
        guestEmail: "no-es-un-email",
        checkOut: "2027-03-10",
      }),
      t,
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors).toEqual({
      roomTypeId: "Elige un tipo de habitación",
      guestName: "Escribe el nombre del huésped (mínimo 2 letras)",
      guestEmail: "Ese email no es válido",
      checkOut: "La salida va después de la llegada, y como mucho 60 noches",
    });
  });
});

describe("precio antes de guardar", () => {
  it("suma las noches de su tipo y plan; la de salida no se cobra", () => {
    const rates = [
      rate("2027-03-10", 10000),
      rate("2027-03-11", 12000),
      rate("2027-03-12", 99900),
      rate("2027-03-10", 50000, 1, OTHER_TYPE),
    ];
    expect(previewQuote(filled(), rates)).toEqual({
      state: "ok",
      nights: 2,
      totalCents: 22000,
      nightly: [
        { date: "2027-03-10", amountCents: 10000 },
        { date: "2027-03-11", amountCents: 12000 },
      ],
    });
  });

  it("no da precio si falta alguna noche o no llega a la estancia mínima", () => {
    expect(previewQuote(filled(), [rate("2027-03-10", 10000)])).toEqual({
      state: "missing_rates",
      dates: ["2027-03-11"],
    });
    expect(
      previewQuote(filled(), [rate("2027-03-10", 10000, 3), rate("2027-03-11", 10000)]),
    ).toEqual({ state: "min_stay", minStay: 3 });
  });

  it("espera a tener tipo, plan y precios", () => {
    expect(previewQuote(filled({ roomTypeId: "" }), [])).toEqual({ state: "incomplete" });
    expect(previewQuote(filled(), undefined)).toEqual({ state: "incomplete" });
  });
});

describe("reglas del formulario", () => {
  it("avisa si no caben", () => {
    const type = { maxOccupancy: 2 } as RoomType;
    expect(capacityProblem(type, filled({ adults: 2, children: 1 }), t)).toBe(
      "Ese tipo admite como mucho 2 personas",
    );
    expect(capacityProblem(type, filled({ adults: 2 }), t)).toBeNull();
  });

  it("al cambiar de tipo se quita la habitación elegida", () => {
    expect(updateValues(filled({ roomId: ROOM }), "roomTypeId", OTHER_TYPE).roomId).toBe("");
  });

  it("si la llegada pasa la salida, conserva el número de noches", () => {
    expect(updateValues(filled(), "checkIn", "2027-03-20")).toMatchObject({
      checkIn: "2027-03-20",
      checkOut: "2027-03-22",
    });
  });

  it("solo ofrece habitaciones activas del tipo, en orden natural", () => {
    const rooms = [
      { id: "a", roomTypeId: TYPE, number: "110", floor: 1, active: true },
      { id: "b", roomTypeId: TYPE, number: "102", floor: 1, active: true },
      { id: "c", roomTypeId: TYPE, number: "103", floor: 1, active: false },
      { id: "d", roomTypeId: OTHER_TYPE, number: "101", floor: 1, active: true },
    ];
    expect(roomsOfType(rooms, TYPE).map((room) => room.number)).toEqual(["102", "110"]);
  });
});

describe("campos de fecha vacíos", () => {
  it("no rompe si se borra una fecha: 0 noches y sin precio", () => {
    expect(previewQuote(filled({ checkOut: "" }), [])).toEqual({ state: "incomplete" });
    expect(toPayload(filled({ checkIn: "" }), t).ok).toBe(false);
  });
});
