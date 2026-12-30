import { describe, expect, it } from "vitest";
import { stayNights, todayIn } from "./dates.js";
import { cancellationFee, formatReservationCode, quoteStay } from "./reservations.js";

const rates = (entries: [string, number, number?][]) =>
  new Map(entries.map(([date, amountCents, minStay = 1]) => [date, { amountCents, minStay }]));

describe("precio de una estancia", () => {
  it("suma las noches, sin contar el día de salida", () => {
    const nights = stayNights("2026-12-23", "2026-12-27");
    const quote = quoteStay(
      nights,
      rates([
        ["2026-12-23", 13700],
        ["2026-12-24", 13700],
        ["2026-12-25", 15300],
        ["2026-12-26", 15300],
      ]),
    );

    expect(nights).toEqual(["2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"]);
    expect(quote).toMatchObject({ ok: true, totalCents: 58000 });
  });

  it("no vende si falta el precio de alguna noche", () => {
    const quote = quoteStay(
      stayNights("2027-01-01", "2027-01-04"),
      rates([
        ["2027-01-01", 9000],
        ["2027-01-03", 9000],
      ]),
    );
    expect(quote).toEqual({ ok: false, reason: "missing_rates", dates: ["2027-01-02"] });
  });

  it("respeta la estancia mínima de la noche de llegada", () => {
    const quote = quoteStay(
      stayNights("2027-08-14", "2027-08-16"),
      rates([
        ["2027-08-14", 15000, 3],
        ["2027-08-15", 15000],
      ]),
    );
    expect(quote).toEqual({ ok: false, reason: "min_stay", minStay: 3 });
  });
});

describe("penalización por cancelar", () => {
  const nightly = [
    { date: "2026-12-23", amountCents: 13700 },
    { date: "2026-12-24", amountCents: 15300 },
  ];
  const flexible = {
    checkIn: "2026-12-23",
    freeCancellationDays: 2,
    penalty: "first_night" as const,
    nightly,
  };

  it("es gratis hasta el último día del plazo, ese incluido", () => {
    expect(cancellationFee(flexible, "2026-12-20")).toBe(0);
    expect(cancellationFee(flexible, "2026-12-21")).toBe(0);
  });

  it("fuera de plazo cobra la primera noche", () => {
    expect(cancellationFee(flexible, "2026-12-22")).toBe(13700);
  });

  it("una tarifa no reembolsable cobra siempre lo que diga su penalización", () => {
    const nonRefundable = {
      ...flexible,
      freeCancellationDays: null,
      penalty: "full_stay" as const,
    };
    expect(cancellationFee(nonRefundable, "2026-01-01")).toBe(29000);
  });
});

describe("utilidades", () => {
  it("formatea el número de reserva", () => {
    expect(formatReservationCode(7)).toBe("R-0007");
    expect(formatReservationCode(12345)).toBe("R-12345");
  });

  it("calcula hoy en el huso del hotel, no en UTC", () => {
    // 23:30 UTC del 31 de diciembre = 00:30 del 1 de enero en Madrid.
    const now = new Date("2026-12-31T23:30:00Z");
    expect(todayIn("Europe/Madrid", now)).toBe("2027-01-01");
    expect(todayIn("UTC", now)).toBe("2026-12-31");
  });
});
