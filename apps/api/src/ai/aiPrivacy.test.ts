import { describe, expect, it } from "vitest";
import { anonymousSample, PersonalData } from "./aiPrivacy.js";

describe("los datos personales no salen hacia la IA", () => {
  it("tapa lo que se reconoce por su forma y lo devuelve igual", () => {
    const privacy = new PersonalData(["Ana García López"]);
    const text =
      "ana garcía lópez, DNI 12345678Z, ana@correo.es, 612 345 678, +34 612345678, ES91 2100 0418 4502 0005 1332, tarjeta 4111 1111 1111 1111";
    const hidden = privacy.hideText(text);
    for (const secret of ["garcía", "12345678Z", "correo.es", "345", "2100", "4111"]) {
      expect(hidden).not.toContain(secret);
    }
    expect(privacy.showText(hidden)).toBe(text);
  });

  it("no toca fechas, reservas, importes, habitaciones ni ids", () => {
    const text =
      "R-0412 del 2026-12-28 al 2026-12-30 en la 105 por 12000 céntimos, id 6f9619ff-8b86-4d01-b42d-00cf4fc964ff";
    expect(new PersonalData().hideText(text)).toBe(text);
  });

  it("tapa los campos personales de la API, también el nombre dentro de una nota", () => {
    const privacy = new PersonalData();
    const data = {
      notes: "Avisar a Luis Pérez a su llegada",
      guestName: "Luis Pérez",
      guestPhone: "600",
      roomType: { name: "Doble", code: "DBL" },
      team: [{ name: "Eva Ruiz", email: "eva@hotel.es" }],
    };
    const hidden = privacy.hide(data);
    expect(JSON.stringify(hidden)).not.toMatch(/Luis|Pérez|600|Eva|eva@/);
    expect(hidden).toMatchObject({ roomType: { name: "Doble", code: "DBL" } });
    expect(privacy.show(hidden)).toEqual(data);
  });

  it("en un Excel enseña tipos y fechas, y de las personas solo la forma", () => {
    const headers = ["Cliente", "Llegada", "Tipo", "Columna 4"];
    const rows = [
      ["Ana García", "2026-12-28", "Doble", "Marta Gil"],
      ["Luis Pérez", "2026-12-29", "Doble", "Juan Mora"],
    ];
    expect(anonymousSample(headers, rows, 5)).toEqual([
      ["Aaa Aaaaaa", "2026-12-28", "Doble", "Aaaaa Aaa"],
      ["Aaaa Aaaaa", "2026-12-29", "Doble", "Aaaa Aaaa"],
    ]);
  });
});
