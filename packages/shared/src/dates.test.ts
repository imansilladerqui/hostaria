import { describe, expect, it } from "vitest";
import { addDays, daysBetween, eachDate, isoWeekday } from "./dates.js";

describe("fechas de estancia", () => {
  it("suma días cruzando meses y años", () => {
    expect(addDays("2027-01-31", 1)).toBe("2027-02-01");
    expect(addDays("2027-12-31", 1)).toBe("2028-01-01");
  });

  it("respeta los años bisiestos", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
  });

  it("no se descuadra con el cambio de hora (último domingo de marzo y de octubre)", () => {
    expect(eachDate("2027-03-27", "2027-03-29")).toEqual([
      "2027-03-27",
      "2027-03-28",
      "2027-03-29",
    ]);
    expect(daysBetween("2027-10-30", "2027-11-01")).toBe(2);
  });

  it("devuelve el día de la semana ISO (1 = lunes, 7 = domingo)", () => {
    expect(isoWeekday("2027-03-01")).toBe(1);
    expect(isoWeekday("2027-03-07")).toBe(7);
  });

  it("incluye las dos fechas del rango", () => {
    expect(eachDate("2027-03-01", "2027-03-01")).toEqual(["2027-03-01"]);
    expect(eachDate("2027-03-01", "2027-03-07")).toHaveLength(7);
  });
});
