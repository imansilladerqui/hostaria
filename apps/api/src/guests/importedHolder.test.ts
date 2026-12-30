import { describe, expect, it } from "vitest";
import { splitName } from "./importedHolder.js";

describe("el nombre del titular, del Excel a la ficha", () => {
  it("nombre y dos apellidos, en el orden de siempre o con coma", () => {
    expect(splitName("Ana García López")).toEqual({
      firstName: "Ana",
      lastName1: "García",
      lastName2: "López",
    });
    expect(splitName("García López, Ana María")).toEqual({
      firstName: "Ana María",
      lastName1: "García",
      lastName2: "López",
    });
    expect(splitName("  John   Smith ")).toEqual({
      firstName: "John",
      lastName1: "Smith",
      lastName2: null,
    });
    expect(splitName("Madonna")).toEqual({ firstName: "Madonna", lastName1: "", lastName2: null });
  });
});
