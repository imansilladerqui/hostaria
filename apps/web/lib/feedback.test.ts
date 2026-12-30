import { describe, expect, it } from "vitest";
import { testMessages } from "@/test/messages";
import { ApiError } from "./api";
import { errorMessage } from "./feedback";
import { createTranslator } from "./i18n";

const es = createTranslator("es", testMessages.es);
const en = createTranslator("en", testMessages.en);

describe("mensaje de error del snackbar", () => {
  it("traduce el código del backend al idioma de la persona", () => {
    const error = new ApiError(409, {
      code: "noAvailability",
      message: "No hay disponibilidad para esas noches",
    });
    expect(errorMessage(error, es)).toBe("No hay disponibilidad para esas noches");
    expect(errorMessage(error, en)).toBe("No availability for those nights");
  });

  it("usa los datos del error como variables, con plural", () => {
    const error = new ApiError(429, { code: "tooManyAttempts", message: "…", minutes: 1 });
    expect(errorMessage(error, en)).toBe("Too many failed attempts. Try again in 1 minute.");
    const five = new ApiError(429, { code: "tooManyAttempts", message: "…", minutes: 5 });
    expect(errorMessage(five, es)).toBe(
      "Demasiados intentos fallidos. Vuelve a probar en 5 minutos.",
    );
  });

  it("un código desconocido cae al texto de la API", () => {
    const error = new ApiError(409, { code: "somethingNew", message: "Algo nuevo" });
    expect(errorMessage(error, en)).toBe("Algo nuevo");
  });

  it("añade el detalle traducido de una validación", () => {
    const error = new ApiError(400, {
      code: "invalidData",
      message: "Datos inválidos",
      issues: [{ path: "checkOut", code: "stayInvalid", max: 30 }],
    });
    expect(errorMessage(error, en)).toBe(
      "Invalid data: Departure must be after arrival, and at most 30 nights",
    );
  });

  it("no enseña detalles internos de un 500", () => {
    expect(errorMessage(new ApiError(500, { message: "Internal server error" }), es)).toBe(
      "El servidor ha fallado. Inténtalo de nuevo en un momento.",
    );
  });

  it("distingue un corte de red", () => {
    expect(errorMessage(new TypeError("Failed to fetch"), en)).toBe(
      "Can't reach the server. Check your connection.",
    );
  });
});
