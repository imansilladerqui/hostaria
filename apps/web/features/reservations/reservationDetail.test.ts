import type { ReservationDetail } from "@hostaria/shared";
import { describe, expect, it } from "vitest";
import {
  canCancel,
  cancellationInfo,
  guestChanges,
  guestValues,
  isOpen,
  moveChanges,
  movePreview,
  moveValues,
  parseGuest,
  updateMoveValues,
} from "./reservationDetail";

const DBL = "3f0d4c7e-6a51-4b7a-9d3e-5a2f8c9b0e13";
const SUI = "5f0d4c7e-6a51-4b7a-9d3e-5a2f8c9b0e15";
const ROOM = "6f0d4c7e-6a51-4b7a-9d3e-5a2f8c9b0e16";
const PLAN = "1f0d4c7e-6a51-4b7a-9d3e-5a2f8c9b0e11";

const reservation = (overrides: Partial<ReservationDetail> = {}): ReservationDetail => ({
  id: "7f0d4c7e-6a51-4b7a-9d3e-5a2f8c9b0e17",
  code: "R-0142",
  status: "confirmed",
  source: "direct",
  externalRef: null,
  roomTypeId: DBL,
  roomId: ROOM,
  ratePlanId: PLAN,
  checkIn: "2026-12-23",
  checkOut: "2026-12-27",
  nights: 4,
  adults: 2,
  children: 0,
  guestName: "Laura Gómez",
  guestEmail: null,
  guestPhone: null,
  notes: "",
  totalCents: 58000,
  cancellationFeeCents: null,
  cancelledAt: null,
  onlineCheckinAt: null,
  payment: "none",
  nightly: [
    { date: "2026-12-23", amountCents: 13700 },
    { date: "2026-12-24", amountCents: 13700 },
    { date: "2026-12-25", amountCents: 15300 },
    { date: "2026-12-26", amountCents: 15300 },
  ],
  cancellationPolicy: { freeCancellationDays: 2, penalty: "first_night" },
  ...overrides,
});

import { createTranslator } from "@/lib/i18n";
import { testMessages } from "@/test/messages";

describe("qué se puede hacer según el estado", () => {
  it.each([
    ["confirmed", true, true],
    ["checked_in", true, false],
    ["checked_out", false, false],
    ["cancelled", false, false],
  ] as const)("%s: modificar %s, cancelar %s", (status, open, cancel) => {
    expect(isOpen(status)).toBe(open);
    expect(canCancel(status)).toBe(cancel);
  });
});

describe("cancellationInfo", () => {
  it("dentro de plazo es gratis y dice hasta cuándo", () => {
    expect(cancellationInfo(reservation(), "2026-12-21")).toEqual({
      feeCents: 0,
      deadline: "2026-12-21",
      free: true,
    });
  });

  it("fuera de plazo cobra la primera noche (el boceto: 137 €)", () => {
    expect(cancellationInfo(reservation(), "2026-12-22")).toMatchObject({
      feeCents: 13700,
      free: false,
    });
  });

  it("no reembolsable: sin fecha límite y estancia entera", () => {
    const info = cancellationInfo(
      reservation({ cancellationPolicy: { freeCancellationDays: null, penalty: "full_stay" } }),
      "2026-11-01",
    );
    expect(info).toEqual({ feeCents: 58000, deadline: null, free: false });
  });
});

describe("datos del huésped", () => {
  it("solo envía lo que cambió, con email en minúsculas y vacío como null", () => {
    const current = reservation({ guestPhone: "+34 600 000 142" });
    const values = { ...guestValues(current), guestEmail: " Laura@Correo.TEST ", guestPhone: "" };
    expect(guestChanges(current, values)).toEqual({
      guestEmail: "laura@correo.test",
      guestPhone: null,
    });
  });

  it("sin cambios no hay nada que enviar", () => {
    expect(guestChanges(reservation(), guestValues(reservation()))).toEqual({});
  });

  it("valida con el esquema de la API", () => {
    const parsed = parseGuest(
      { guestEmail: "no-es-email" },
      createTranslator("es", testMessages.es),
    );
    expect(parsed).toEqual({ ok: false, errors: { guestEmail: "Ese email no parece válido" } });
  });
});

describe("cambiar estancia", () => {
  it("si cambia una fecha, se envían las dos (la API valida el par)", () => {
    const current = reservation();
    expect(moveChanges(current, { ...moveValues(current), checkOut: "2026-12-28" })).toEqual({
      checkIn: "2026-12-23",
      checkOut: "2026-12-28",
    });
  });

  it("quitar la habitación se envía como null", () => {
    const current = reservation();
    expect(moveChanges(current, { ...moveValues(current), roomId: "" })).toEqual({ roomId: null });
  });

  it("cambiar de tipo vacía la habitación; correr la llegada conserva las noches", () => {
    const values = moveValues(reservation());
    expect(updateMoveValues(values, "roomTypeId", SUI).roomId).toBe("");
    expect(updateMoveValues(values, "checkIn", "2026-12-30")).toMatchObject({
      checkIn: "2026-12-30",
      checkOut: "2027-01-03",
    });
  });

  it("cambiar solo de habitación conserva el precio; cambiar fechas lo recalcula", () => {
    const current = reservation();
    expect(movePreview(current, { ...moveValues(current), roomId: "" }, [])).toEqual({
      kind: "same_price",
    });
    const rates = ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"].map((date) => ({
      ratePlanId: PLAN,
      roomTypeId: DBL,
      date,
      amountCents: 10000,
      minStay: 1,
    }));
    const preview = movePreview(
      current,
      { ...moveValues(current), checkIn: "2026-12-24", checkOut: "2026-12-28" },
      rates,
    );
    expect(preview).toMatchObject({ kind: "requote", quote: { state: "ok", totalCents: 40000 } });
  });
});
