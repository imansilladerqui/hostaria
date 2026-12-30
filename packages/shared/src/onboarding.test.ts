import { describe, expect, it } from "vitest";
import { importRoomTypesSchema, signupSchema } from "./onboarding.js";

describe("los tipos que trae el Excel", () => {
  it("pide cuántas habitaciones y su precio, con cifras razonables", () => {
    const doble = { name: "Doble", rooms: 50, priceCents: 2500, maxOccupancy: 2 };
    expect(importRoomTypesSchema.parse({ types: [doble] }).types[0]?.rooms).toBe(50);
    expect(importRoomTypesSchema.safeParse({ types: [] }).success).toBe(false);
    expect(importRoomTypesSchema.safeParse({ types: [{ ...doble, rooms: 0 }] }).success).toBe(
      false,
    );
    expect(importRoomTypesSchema.safeParse({ types: [{ ...doble, rooms: 5000 }] }).success).toBe(
      false,
    );
    expect(importRoomTypesSchema.safeParse({ types: [{ ...doble, priceCents: 0 }] }).success).toBe(
      false,
    );
  });
});

describe("el alta", () => {
  it("solo acepta tokens con la forma de los nuestros", () => {
    const hotel = {
      name: "Hotel Mar",
      legalName: "Hotel Mar SL",
      taxId: "B12345674",
      address: "Calle Mayor 1, Cádiz",
    };
    const token = "a".repeat(43);
    expect(signupSchema.safeParse({ token, password: "x", hotel }).success).toBe(true);
    expect(signupSchema.safeParse({ token: "corto", password: "x", hotel }).success).toBe(false);
  });
});
