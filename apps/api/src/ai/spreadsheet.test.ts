import { describe, expect, it } from "vitest";
import { redact } from "./aiClient.js";
import { dateOrder, parseCsv, toCents, toDate } from "./spreadsheet.js";

describe("leer el Excel", () => {
  it("entiende las fechas como las escribe cada programa", () => {
    expect(toDate("2027-03-10")).toBe("2027-03-10");
    expect(toDate("10/03/2027")).toBe("2027-03-10");
    expect(toDate("10-03-27")).toBe("2027-03-10");
    expect(toDate(new Date("2027-03-10T00:00:00Z"))).toBe("2027-03-10");
    // Número de serie de Excel: 46456 = 10/03/2027.
    expect(toDate(46456)).toBe("2027-03-10");
    expect(toDate("31/02/2027")).toBeNull();
    expect(toDate("mañana")).toBeNull();
    // Fechas americanas: el orden se deduce de la columna entera.
    expect(dateOrder(["1/21/2027", "2/3/2027"])).toBe("mdy");
    expect(dateOrder(["21/01/2027", "2/3/2027"])).toBe("dmy");
    expect(dateOrder(["01/02/2027"])).toBe("dmy");
    expect(toDate("1/21/2027", "mdy")).toBe("2027-01-21");
  });

  it("entiende importes con miles, decimales y euros", () => {
    expect(toCents("1.234,56 €")).toBe(123456);
    expect(toCents("1,234.56")).toBe(123456);
    expect(toCents("345,5")).toBe(34550);
    expect(toCents("1.200")).toBe(120000);
    expect(toCents(199.9)).toBe(19990);
    expect(toCents("gratis")).toBeNull();
  });

  it("lee CSV con «;» y comillas", () => {
    expect(parseCsv('a;b\n"uno; dos";"con ""comillas"""\n\n')).toEqual([
      ["a", "b"],
      ["uno; dos", 'con "comillas"'],
    ]);
  });
});

describe("la clave de la IA", () => {
  it("tapa la clave en cualquier texto", () => {
    expect(redact("401 invalid x-api-key: sk-123456", "sk-123456")).toBe(
      "401 invalid x-api-key: [clave]",
    );
  });
});
