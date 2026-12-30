import { describe, expect, it } from "vitest";
import { folded, reservationNumber, roomNumber } from "./screenNames.js";

describe("lo que escribe recepción, como lo escribe", () => {
  it("códigos de reserva de mil maneras", () => {
    for (const code of ["R-0412", "r-412", "R 412", "R412", "reserva 412", "Reserva 0412", "R.412"])
      expect(reservationNumber(code)).toBe(412);
    for (const other of ["412", "STD", "R-", "habitación 412", ""])
      expect(reservationNumber(other)).toBeNull();
  });

  it("habitaciones con su artículo o su abreviatura", () => {
    for (const room of [
      "112",
      "la 112",
      "La 112",
      "hab. 112",
      "hab 112",
      "habitación 112",
      "Habitacion 112",
      "room 112",
      "nº 112",
    ])
      expect(roomNumber(room)).toBe("112");
    expect(roomNumber("Ático A")).toBe("Ático A");
  });

  it("nombres sin importar tildes, mayúsculas ni espacios", () => {
    expect(folded("  Doble   Superior ")).toBe(folded("doble superior"));
    expect(folded("Ático")).toBe("atico");
  });
});
