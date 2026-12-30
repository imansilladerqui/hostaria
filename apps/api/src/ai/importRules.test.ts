import { describe, expect, it } from "vitest";
import { convertRows, isCancelled, isTotalRow } from "./spreadsheet.js";

describe("lo que no se importa", () => {
  it("reconoce las canceladas como las escribe cada programa", () => {
    for (const status of ["Canceled", "Cancelada", "ANULADA", "No show", "no-show", "Rechazada"])
      expect(isCancelled(status)).toBe(true);
    for (const status of ["Confirmed", "Confirmada", "Started", "En curso", "", null])
      expect(isCancelled(status)).toBe(false);
  });

  it("la fila de totales no es una reserva, aunque se llame parecido a otra cosa", () => {
    expect(isTotalRow(["Total", null, 940])).toBe(true);
    expect(isTotalRow([null, "TOTALES", 3])).toBe(true);
    expect(isTotalRow(["Suma", 12])).toBe(true);
    expect(isTotalRow(["Totana Pérez", "10/03/2027"])).toBe(false);
    expect(isTotalRow(["A-1", "Total Hotels SL"])).toBe(false);
  });

  it("el mismo localizador dos veces en el archivo: la segunda se rechaza y dice dónde está", () => {
    const sheet = {
      headers: ["Ref", "Huésped", "Llegada", "Salida", "Tipo", "Total"],
      rows: [
        ["A-1", "Ana Prueba", "10/03/2027", "12/03/2027", "Doble", "180"],
        ["A-1", "Otra Prueba", "20/03/2027", "22/03/2027", "Doble", "180"],
      ],
    };
    const { rows, rejected } = convertRows(
      sheet,
      {
        reference: "Ref",
        guestName: "Huésped",
        checkIn: "Llegada",
        checkOut: "Salida",
        roomType: "Tipo",
        totalCents: "Total",
      } as never,
      [{ id: "t1", code: "DOB", name: "Doble" }],
    );
    expect(rows).toHaveLength(1);
    expect(rejected).toEqual([
      { line: 3, problems: ["Localizador repetido: ya está en la fila 2"] },
    ]);
  });
});
