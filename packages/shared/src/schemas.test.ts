import { describe, expect, it } from "vitest";
import { updateHotelSchema } from "./hotel.js";
import {
  createRatePlanSchema,
  updateCancellationPolicySchema,
  updateRatePlanSchema,
} from "./rates.js";
import {
  createRoomSchema,
  createRoomTypeSchema,
  updateRoomSchema,
  updateRoomTypeSchema,
} from "./rooms.js";

const ROOM_TYPE_ID = "00000000-0000-4000-8000-000000000000";

describe("esquemas de modificación (PATCH)", () => {
  // Un PATCH solo debe tocar lo que se envía. Si el esquema inventa campos por defecto,
  // el UPDATE los sobrescribe en silencio.
  it.each([
    ["tipo de habitación", updateRoomTypeSchema, { name: "Nuevo nombre" }],
    ["habitación", updateRoomSchema, { number: "101B" }],
    ["plan de tarifa", updateRatePlanSchema, { name: "Nuevo nombre" }],
    ["política", updateCancellationPolicySchema, { name: "Nuevo nombre" }],
    ["hotel", updateHotelSchema, { name: "Nuevo nombre" }],
  ])("%s: devuelve solo los campos enviados", (_name, schema, input) => {
    expect(schema.parse(input)).toEqual(input);
  });

  it.each([
    ["tipo de habitación", updateRoomTypeSchema],
    ["habitación", updateRoomSchema],
    ["plan de tarifa", updateRatePlanSchema],
    ["política", updateCancellationPolicySchema],
  ])("%s: rechaza un cambio vacío", (_name, schema) => {
    expect(schema.safeParse({}).success).toBe(false);
  });
});

describe("esquemas de creación", () => {
  it("rellenan los valores por defecto", () => {
    expect(
      createRoomTypeSchema.parse({ code: "dbl", name: "Doble", baseOccupancy: 2, maxOccupancy: 2 }),
    ).toMatchObject({ code: "DBL", description: "", sortOrder: 0, active: true });
    expect(createRoomSchema.parse({ roomTypeId: ROOM_TYPE_ID, number: "101" })).toMatchObject({
      floor: null,
      active: true,
    });
    expect(
      createRatePlanSchema.parse({
        code: "flex",
        name: "Flexible",
        mealPlan: "room_only",
        cancellationPolicyId: ROOM_TYPE_ID,
      }),
    ).toMatchObject({ code: "FLEX", active: true });
  });
});
