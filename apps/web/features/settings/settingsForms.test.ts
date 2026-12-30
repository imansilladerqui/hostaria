import type { Hotel, Room } from "@hostaria/shared";
import { describe, expect, it } from "vitest";
import { createTranslator } from "@/lib/i18n";
import { testMessages } from "@/test/messages";
import {
  byRoomNumber,
  hotelChanges,
  parseHotel,
  parseRoom,
  parseRoomType,
  roomTypeValues,
  roomValues,
} from "./settingsForms";

const t = createTranslator("es", testMessages.es);
const parseRoomTypeEs = (values: Parameters<typeof parseRoomType>[0]) => parseRoomType(values, t);
const parseRoomEs = (values: Parameters<typeof parseRoom>[0]) => parseRoom(values, t);
const parseHotelEs = (values: Parameters<typeof parseHotel>[0]) => parseHotel(values, t);

describe("tipos de habitación", () => {
  it("un tipo nuevo empieza activo, para 2 y al final del orden", () => {
    expect(roomTypeValues(null, 30)).toMatchObject({
      baseOccupancy: "2",
      active: true,
      sortOrder: "30",
    });
  });

  it("convierte los números escritos y pone el código en mayúsculas", () => {
    const parsed = parseRoomTypeEs({
      ...roomTypeValues(null),
      code: "twn",
      name: "Twin",
      maxOccupancy: "3",
    });
    expect(parsed).toMatchObject({ ok: true, data: { code: "TWN", maxOccupancy: 3 } });
  });

  it("un número vacío es un error, no un cero", () => {
    const parsed = parseRoomTypeEs({
      ...roomTypeValues(null),
      code: "DBL",
      name: "Doble",
      maxOccupancy: "",
    });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.maxOccupancy).toBe("Entre 1 y 12 personas");
  });
});

describe("habitaciones", () => {
  const typeId = "8c1c8a3e-5d5b-4d2f-9a51-3a0e0d2f1c11";

  it("la planta vacía se guarda como null", () => {
    expect(parseRoomEs({ ...roomValues(null, typeId), number: "101" })).toMatchObject({
      ok: true,
      data: { floor: null },
    });
  });

  it("ordena como una persona: 2 < 10 < 101", () => {
    const rooms = ["101", "10", "2"].map((number) => ({ number }) as Room);
    expect(rooms.sort(byRoomNumber).map((room) => room.number)).toEqual(["2", "10", "101"]);
  });
});

describe("hotel", () => {
  const hotel = {
    name: "Colibrí",
    legalName: "Colibrí SL",
    taxId: "B12345674",
    address: "Calle Mayor 1, 28013 Madrid",
  } as Hotel;

  it("solo envía lo que cambió", () => {
    expect(hotelChanges(hotel, { ...hotel, name: "Colibrí Centro" })).toEqual({
      name: "Colibrí Centro",
    });
    expect(hotelChanges(hotel, { ...hotel, name: " Colibrí " })).toEqual({});
  });

  it("valida el cambio con el esquema de la API", () => {
    expect(parseHotelEs({ taxId: "B1" })).toEqual({
      ok: false,
      errors: { taxId: "Escribe el NIF o CIF (5 a 20 caracteres)" },
    });
  });
});
