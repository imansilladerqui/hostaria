import type { InvoiceSummary } from "@hostaria/shared";
import { describe, expect, it } from "vitest";
import { invoicesCsv } from "./invoiceCsv.js";

describe("el CSV de facturas", () => {
  it("no deja que un nombre se ejecute como fórmula en Excel, y los importes negativos siguen siendo números", () => {
    const summary = {
      issueDate: "2026-12-22",
      code: "R2026-0001",
      kind: "rectifying",
      rectifies: { code: "F2026-0001" },
      recipientTaxId: "B12345678",
      recipientName: '=HYPERLINK("http://malo.example","Pincha")',
      reservationCode: "R-0001",
    } as unknown as InvoiceSummary;
    const csv = invoicesCsv([
      { summary, taxes: [{ rateBp: 1000, baseCents: -27545, taxCents: -2755 }] },
    ]);
    const row = csv.split("\r\n")[1] ?? "";
    expect(row).toContain(`"'=HYPERLINK(""http://malo.example"",""Pincha"")"`);
    expect(row).toContain(";-275,45;");
  });
});
