import { describe, expect, it } from "vitest";
import {
  ageOn,
  checkInProblem,
  checkOutDate,
  type GuestInput,
  guestInputSchema,
  isValidSpanishId,
  normalizeDocument,
  travellerProblems,
} from "./guests.js";

const adult: GuestInput = {
  firstName: "Ana",
  lastName1: "García",
  lastName2: "López",
  birthDate: "1990-05-10",
  sex: "female",
  nationality: "ESP",
  documentType: "dni",
  documentNumber: "12345678Z",
  documentSupport: null,
  email: null,
  phone: null,
  address: "Calle Mayor 1",
  city: "Madrid",
  postalCode: "28013",
  country: "ESP",
};

describe("documento de identidad", () => {
  it("limpia espacios, puntos y guiones y pasa a mayúsculas", () => {
    expect(normalizeDocument(" 12.345.678-z ")).toBe("12345678Z");
  });

  it("comprueba la letra del DNI con el módulo 23", () => {
    expect(isValidSpanishId("dni", "12345678Z")).toBe(true);
    expect(isValidSpanishId("dni", "12345678A")).toBe(false);
    expect(isValidSpanishId("dni", "1234567Z")).toBe(false);
  });

  it("en el NIE cambia X, Y, Z por 0, 1, 2 antes de calcular", () => {
    expect(isValidSpanishId("nie", "X1234567L")).toBe(true);
    expect(isValidSpanishId("nie", "Y1234567X")).toBe(true);
    expect(isValidSpanishId("nie", "X1234567A")).toBe(false);
  });

  it("rechaza un DNI con la letra mal y acepta un pasaporte sin comprobarlo", () => {
    expect(guestInputSchema.safeParse({ ...adult, documentNumber: "12345678A" }).success).toBe(
      false,
    );
    expect(
      guestInputSchema.safeParse({ ...adult, documentType: "passport", documentNumber: "XK123" })
        .success,
    ).toBe(true);
  });

  it("exige tipo y número juntos", () => {
    const parsed = guestInputSchema.safeParse({ ...adult, documentNumber: null });
    expect(parsed.success).toBe(false);
  });
});

describe("edad", () => {
  it("cuenta los años cumplidos, no los del calendario", () => {
    expect(ageOn("2012-12-23", "2026-12-22")).toBe(13);
    expect(ageOn("2012-12-22", "2026-12-22")).toBe(14);
  });
});

describe("cuándo se puede hacer el check-in", () => {
  const reservation = {
    status: "confirmed" as const,
    roomId: "room",
    checkIn: "2026-12-22",
    checkOut: "2026-12-25",
  };

  it("el día de llegada y hasta la víspera de la salida", () => {
    expect(checkInProblem(reservation, "2026-12-22")).toBeNull();
    expect(checkInProblem(reservation, "2026-12-24")).toBeNull();
  });

  it("ni antes de la llegada ni el día de salida", () => {
    expect(checkInProblem(reservation, "2026-12-21")).toEqual({
      code: "tooEarly",
      checkIn: "2026-12-22",
    });
    expect(checkInProblem(reservation, "2026-12-25")?.code).toBe("tooLate");
  });

  it("necesita habitación asignada y una reserva confirmada", () => {
    expect(checkInProblem({ ...reservation, roomId: null }, "2026-12-22")?.code).toBe("noRoom");
    expect(checkInProblem({ ...reservation, status: "checked_in" }, "2026-12-22")?.code).toBe(
      "notConfirmed",
    );
  });
});

describe("viajeros del parte", () => {
  it("registra a todos los que viajan", () => {
    expect(travellerProblems([adult], { adults: 2, children: 0 }, "2026-12-22")).toEqual([
      { code: "travellerCount", expected: 2, got: 1 },
    ]);
  });

  it("un menor de 14 puede ir sin documento; con 14, no", () => {
    const child = { ...adult, documentType: null, documentNumber: null, birthDate: "2015-01-01" };
    expect(travellerProblems([adult, child], { adults: 1, children: 1 }, "2026-12-22")).toEqual([]);
    const teen = { ...child, birthDate: "2012-01-01" };
    expect(travellerProblems([adult, teen], { adults: 1, children: 1 }, "2026-12-22")).toEqual([
      { code: "documentRequired", index: 1 },
    ]);
  });

  it("con DNI o NIE pide el segundo apellido", () => {
    expect(
      travellerProblems([{ ...adult, lastName2: null }], { adults: 1, children: 0 }, "2026-12-22"),
    ).toEqual([{ code: "secondSurnameRequired", index: 0 }]);
  });
});

describe("check-out", () => {
  const stay = { checkIn: "2026-12-20", checkOut: "2026-12-25" };

  it("el día previsto o después no cambia la salida", () => {
    expect(checkOutDate(stay, "2026-12-25")).toBe("2026-12-25");
    expect(checkOutDate(stay, "2026-12-26")).toBe("2026-12-25");
  });

  it("si se va antes, la estancia se acorta a hoy", () => {
    expect(checkOutDate(stay, "2026-12-22")).toBe("2026-12-22");
  });

  it("quien se va el mismo día de llegada paga una noche", () => {
    expect(checkOutDate(stay, "2026-12-20")).toBe("2026-12-21");
  });
});
