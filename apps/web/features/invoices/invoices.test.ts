import { describe, expect, it } from "vitest";
import { exportHref, monthRange, shiftMonth } from "./invoices";

describe("facturas · utilidades", () => {
  it("el mes va del 1 al último día, también en febrero bisiesto", () => {
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("cambia de año al pasar de enero a diciembre y al revés", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });

  it("el enlace del CSV lleva el periodo", () => {
    expect(exportHref("2026-12-01", "2026-12-31")).toBe(
      "/api/invoices/export?from=2026-12-01&to=2026-12-31",
    );
  });
});
