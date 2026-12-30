import type { ImportRow } from "@hostaria/shared";
import { describe, expect, it } from "vitest";
import {
  attachGuests,
  mergeRooms,
  readGuests,
  readRooms,
  toCountry,
  toDocumentType,
  toSex,
} from "./importExtras.js";
import type { Table } from "./importFiles.js";

const table = (headers: string[], rows: (string | number | Date | null)[][]): Table => ({
  file: "huespedes.csv",
  sheet: "huespedes",
  headerLine: 1,
  headers,
  rows,
  lines: rows.map((_, index) => index + 2),
  preamble: [],
});

describe("otros archivos del mismo PMS", () => {
  it("entiende países, documentos y sexo como los escriben los programas", () => {
    expect(["España", "ES", "esp", "Spain", "Española"].map(toCountry)).toEqual(
      Array(5).fill("ESP"),
    );
    expect(toCountry("Reino Unido")).toBe("GBR");
    expect(toCountry("Atlántida")).toBeNull();
    expect(toDocumentType("Pasaporte", "P123")).toBe("passport");
    expect(toDocumentType(null, "12345678Z")).toBe("dni");
    expect(toDocumentType(null, "X1234567L")).toBe("nie");
    expect(toDocumentType(null, "AB12")).toBeNull();
    expect(["Mujer", "F", "female", "Hombre", "H", "male", "M", ""].map(toSex)).toEqual([
      "female",
      "female",
      "female",
      "male",
      "male",
      "male",
      null,
      null,
    ]);
  });

  it("junta a cada titular con su reserva: localizador, luego email, luego nombre", () => {
    const guests = readGuests(
      table(
        ["Reserva", "Nombre", "Apellidos", "Email", "DNI/Pasaporte", "Nacionalidad", "Nacimiento"],
        [
          ["R-1", "Ana", "Gil", null, "12345678-z", "España", new Date("1985-04-12T00:00:00Z")],
          [null, "Luis", "Prueba", "LUIS@example.test", "P1234567", "Francia", null],
          [null, "Eva", "Sola", null, null, "Italia", null],
        ],
      ),
      {
        reference: "Reserva",
        firstName: "Nombre",
        lastName: "Apellidos",
        email: "Email",
        documentNumber: "DNI/Pasaporte",
        nationality: "Nacionalidad",
        birthDate: "Nacimiento",
      },
    );
    const row = (reference: string, guestName: string, guestEmail: string | null) =>
      ({ reference, guestName, guestEmail, guestPhone: null }) as ImportRow;
    const { rows, matched } = attachGuests(
      [
        row("R-1", "Ana Gil", null),
        row("R-2", "Luis P.", "luis@example.test"),
        row("R-3", "Eva Sola", null),
        row("R-4", "Nadie", null),
      ],
      guests,
    );
    expect(matched).toBe(3);
    expect(rows[0]?.guest).toMatchObject({
      documentType: "dni",
      documentNumber: "12345678Z",
      nationality: "ESP",
      birthDate: "1985-04-12",
    });
    // Un pasaporte sin tipo no se adivina: el documento se deja para el check-in.
    expect(rows[1]?.guest).toMatchObject({
      documentType: null,
      documentNumber: null,
      nationality: "FRA",
    });
    expect(rows[2]?.guest?.nationality).toBe("ITA");
    expect(rows[3]?.guest).toBeUndefined();
  });

  it("la lista de habitaciones completa los tipos, aunque no tengan reservas", () => {
    const rooms = readRooms(
      table(
        ["Hab.", "Categoría"],
        [
          ["101", "Doble"],
          ["102", "Doble"],
          ["301", "Ático"],
          [null, "Doble"],
        ],
      ),
      { number: "Hab.", roomType: "Categoría" },
    );
    expect(rooms).toHaveLength(3);
    const merged = mergeRooms(
      [{ name: "Doble", known: false, reservations: 4, maxGuests: 2, roomNumbers: ["101", "103"] }],
      rooms,
      (name) => name === "Ático",
    );
    expect(merged).toEqual([
      {
        name: "Doble",
        known: false,
        reservations: 4,
        maxGuests: 2,
        roomNumbers: ["101", "102", "103"],
      },
      { name: "Ático", known: true, reservations: 0, maxGuests: 2, roomNumbers: ["301"] },
    ]);
  });
});
