import { describe, expect, it } from "vitest";
import { createTranslator } from "@/lib/i18n";
import { testMessages } from "@/test/messages";
import { applyMove, isMovable, type PlanningReservation, sourceLabel } from "./planningReservation";

const reservation: PlanningReservation = {
  id: "r1",
  code: "R-0001",
  status: "confirmed",
  source: "booking",
  roomTypeId: "dbl",
  roomId: null,
  checkIn: "2026-12-24",
  checkOut: "2026-12-26",
  guestName: "Ana Vega",
  totalCents: 20_000,
};

describe("reserva del planning", () => {
  it("solo se mueve lo confirmado o alojado", () => {
    expect(isMovable(reservation)).toBe(true);
    expect(isMovable({ ...reservation, status: "checked_in" })).toBe(true);
    expect(isMovable({ ...reservation, status: "checked_out" })).toBe(false);
  });

  it("traduce el canal", () => {
    expect(sourceLabel("booking", createTranslator("es", testMessages.es))).toBe("Booking");
    expect(sourceLabel("direct", createTranslator("es", testMessages.es))).toBe("Directa");
    expect(sourceLabel("direct", createTranslator("en", testMessages.en))).toBe("Direct");
  });

  it("asignar habitación solo cambia la habitación", () => {
    expect(applyMove(reservation, { roomId: "203" })).toEqual({ ...reservation, roomId: "203" });
  });

  it("cambiar de tipo sin habitación la deja sin asignar", () => {
    expect(applyMove({ ...reservation, roomId: "101" }, { roomTypeId: "sui" })).toMatchObject({
      roomTypeId: "sui",
      roomId: null,
    });
  });

  it("cambiar fechas mueve entrada y salida juntas", () => {
    expect(applyMove(reservation, { checkIn: "2026-12-28", checkOut: "2026-12-30" })).toMatchObject(
      { checkIn: "2026-12-28", checkOut: "2026-12-30", roomId: null },
    );
  });
});
