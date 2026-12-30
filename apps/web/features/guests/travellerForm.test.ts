import { describe, expect, it } from "vitest";
import { createTranslator } from "@/lib/i18n";
import { testMessages } from "@/test/messages";
import {
  emptyTraveller,
  fromGuest,
  isRequiredAtCheckIn,
  parseGuestEdit,
  parseTravellers,
  type TravellerValues,
} from "./travellerForm";

const t = createTranslator("es", testMessages.es);
const today = "2026-12-22";

// viajero inventado para los tests (DNI de ejemplo válido).
const ana: TravellerValues = {
  ...emptyTraveller({ name: "Ana García López", email: "ana@example.test" }),
  birthDate: "1985-04-12",
  sex: "female",
  documentNumber: "12345678Z",
  address: "Calle Mayor 1",
  city: "Madrid",
  postalCode: "28013",
};

describe("formulario de viajeros", () => {
  it("rellena el titular con lo que sabe la reserva", () => {
    const holder = emptyTraveller({ name: "Ana García López", phone: "600" });
    expect(holder).toMatchObject({
      firstName: "Ana",
      lastName1: "García",
      lastName2: "López",
      phone: "600",
      nationality: "ESP",
    });
  });

  it("convierte el formulario en lo que pide la API", () => {
    const parsed = parseTravellers([ana], { adults: 1, children: 0 }, today, t);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.guests[0]).toMatchObject({ phone: null, documentType: "dni" });
  });

  it("marca la letra del DNI mal escrita en su campo", () => {
    const parsed = parseTravellers(
      [{ ...ana, documentNumber: "12345678A" }],
      { adults: 1, children: 0 },
      today,
      t,
    );
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors[0]?.documentNumber).toBeTruthy();
  });

  it("pide documento a un adulto y deja sin él a un niño", () => {
    const child = { ...ana, firstName: "Leo", birthDate: "2020-01-01", documentType: "" as const };
    const adult = { ...ana, documentType: "" as const };
    expect(parseTravellers([ana, child], { adults: 1, children: 1 }, today, t).ok).toBe(true);
    const parsed = parseTravellers([adult], { adults: 1, children: 0 }, today, t);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors[0]?.documentNumber).toBe(t("checkIn.documentRequired"));
  });

  it("con DNI pide el segundo apellido", () => {
    const parsed = parseTravellers(
      [{ ...ana, lastName2: "" }],
      { adults: 1, children: 0 },
      today,
      t,
    );
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors[0]?.lastName2).toBe(t("checkIn.secondSurnameRequired"));
  });
});

describe("editar la ficha de un huésped", () => {
  // Lo que deja una reserva importada: nombre y contacto, sin datos del parte.
  const imported = fromGuest({
    id: "00000000-0000-4000-8000-000000000001",
    firstName: "Óscar",
    lastName1: "Castro",
    lastName2: null,
    birthDate: null,
    sex: null,
    nationality: null,
    documentType: null,
    documentNumber: null,
    documentSupport: null,
    email: "oscar@example.test",
    phone: null,
    address: null,
    city: null,
    postalCode: null,
    country: null,
    anonymized: false,
  });

  it("guarda solo el DNI: lo demás vacío va como null", () => {
    const parsed = parseGuestEdit(
      { ...imported, documentType: "dni", documentNumber: "12345678z" },
      t,
    );
    expect(parsed).toMatchObject({
      ok: true,
      data: { documentType: "dni", documentNumber: "12345678Z", birthDate: null, city: null },
    });
  });

  it("comprueba la letra del DNI y pide el número si hay tipo", () => {
    const wrong = parseGuestEdit(
      { ...imported, documentType: "dni", documentNumber: "12345678A" },
      t,
    );
    expect(wrong.ok ? {} : wrong.errors).toHaveProperty("documentNumber");
    const missing = parseGuestEdit(
      { ...imported, documentType: "passport", documentNumber: "" },
      t,
    );
    expect(missing.ok ? {} : missing.errors).toHaveProperty("documentNumber");
  });
});

describe("los asteriscos del check-in", () => {
  const marked = (values: TravellerValues) =>
    (Object.keys(values) as (keyof TravellerValues)[]).filter((field) =>
      isRequiredAtCheckIn(values, field, today),
    );

  it("dejar vacío un campo con asterisco no pasa; sin asterisco, sí", () => {
    for (const field of Object.keys(ana) as (keyof TravellerValues)[]) {
      const result = parseTravellers(
        [{ ...ana, [field]: "" }],
        { adults: 1, children: 0 },
        today,
        t,
      );
      expect(result.ok, field).toBe(!isRequiredAtCheckIn(ana, field, today));
    }
  });

  it("el segundo apellido, solo con DNI o NIE; el documento, desde los 14 años", () => {
    expect(marked({ ...ana, documentType: "passport" })).not.toContain("lastName2");
    const child = { ...ana, birthDate: "2020-01-01", documentType: "" as const };
    expect(marked(child)).not.toContain("documentType");
    expect(marked(child)).not.toContain("documentNumber");
  });
});
