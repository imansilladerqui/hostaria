import type { Invoice } from "@hostaria/shared";
import PDFDocument from "pdfkit";
import { spanishDate } from "./invoiceLines.js";

const euros = (cents: number, currency: string) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency }).format(cents / 100);

const percent = (bp: number) => `${(bp / 100).toLocaleString("es-ES")} %`;

const TITLE: Record<Invoice["kind"], string> = {
  simplified: "Factura simplificada",
  complete: "Factura",
  rectifying: "Factura rectificativa",
};

const INK = "#111827";
const MUTED = "#6b7280";
const LINE = "#e5e7eb";

/**
 * El PDF de una factura, generado al pedirlo a partir de los datos guardados. Como la factura
 * no cambia, el PDF tampoco: no hace falta guardar el fichero.
 * Usa la Helvetica que trae todo lector de PDF: sin fuentes que empaquetar.
 */
export const invoicePdf = (invoice: Invoice): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 50,
      info: { Title: `${TITLE[invoice.kind]} ${invoice.code}`, Producer: "hostar.ia" },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const money = (cents: number) => euros(cents, invoice.currency);

    // ── Cabecera ──
    doc.fillColor(INK).font("Helvetica-Bold").fontSize(20).text(TITLE[invoice.kind], left, 50);
    doc.font("Helvetica").fontSize(11).fillColor(MUTED);
    doc.text(`Nº ${invoice.code}`, left, 50, { width, align: "right" });
    doc.text(`Fecha de expedición: ${spanishDate(invoice.issueDate)}`, { width, align: "right" });
    doc.text(`Reserva ${invoice.reservationCode}`, { width, align: "right" });

    // ── Emisor y destinatario ──
    const partiesTop = 120;
    const column = (title: string, x: number, lines: (string | null)[]) => {
      doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .fillColor(MUTED)
        .text(title.toUpperCase(), x, partiesTop);
      doc.font("Helvetica").fontSize(10).fillColor(INK);
      for (const line of lines) if (line) doc.text(line, x, undefined, { width: width / 2 - 10 });
    };
    column("Emisor", left, [
      invoice.issuer.name,
      `NIF ${invoice.issuer.taxId}`,
      invoice.issuer.address,
    ]);
    if (invoice.recipient) {
      column("Destinatario", left + width / 2 + 10, [
        invoice.recipient.name,
        invoice.recipient.taxId ? `NIF ${invoice.recipient.taxId}` : null,
        invoice.recipient.address,
        invoice.recipient.country,
      ]);
    }

    let y = 210;
    if (invoice.rectifies) {
      doc.font("Helvetica-Bold").fontSize(10).fillColor(INK);
      doc.text(`Rectifica la factura ${invoice.rectifies.code}.`, left, y, { width });
      doc.font("Helvetica").text(`Motivo: ${invoice.reason ?? "—"}`, { width });
      y = doc.y + 16;
    }

    // ── Líneas ──
    const cols = {
      concept: left,
      qty: left + width - 190,
      unit: left + width - 140,
      total: left + width - 70,
    };
    const header = (top: number) => {
      doc.font("Helvetica-Bold").fontSize(9).fillColor(MUTED);
      doc.text("CONCEPTO", cols.concept, top);
      doc.text("CANT.", cols.qty, top, { width: 40, align: "right" });
      doc.text("PRECIO", cols.unit, top, { width: 60, align: "right" });
      doc.text("IMPORTE", cols.total, top, { width: 70, align: "right" });
      doc
        .moveTo(left, top + 14)
        .lineTo(left + width, top + 14)
        .strokeColor(LINE)
        .stroke();
      return top + 22;
    };
    y = header(y);
    doc.font("Helvetica").fontSize(10).fillColor(INK);
    for (const line of invoice.lines) {
      const height = doc.heightOfString(line.description, { width: cols.qty - cols.concept - 10 });
      if (y + height > doc.page.height - 160) {
        doc.addPage();
        y = header(50);
        doc.font("Helvetica").fontSize(10).fillColor(INK);
      }
      doc.text(line.description, cols.concept, y, { width: cols.qty - cols.concept - 10 });
      doc.text(String(line.quantity), cols.qty, y, { width: 40, align: "right" });
      doc.text(money(line.unitCents), cols.unit, y, { width: 60, align: "right" });
      doc.text(money(line.totalCents), cols.total, y, { width: 70, align: "right" });
      y += Math.max(height, 12) + 8;
    }
    doc
      .moveTo(left, y)
      .lineTo(left + width, y)
      .strokeColor(LINE)
      .stroke();
    y += 12;

    // ── Totales: base y cuota por tipo, y el total ──
    const totalsX = left + width - 240;
    const row = (label: string, value: string, bold = false) => {
      doc
        .font(bold ? "Helvetica-Bold" : "Helvetica")
        .fontSize(bold ? 12 : 10)
        .fillColor(INK);
      doc.text(label, totalsX, y, { width: 160 });
      doc.text(value, totalsX + 160, y, { width: 80, align: "right" });
      y += bold ? 20 : 16;
    };
    for (const tax of invoice.taxes) {
      row(`Base imponible (${percent(tax.rateBp)})`, money(tax.baseCents));
      row(`IVA ${percent(tax.rateBp)}`, money(tax.taxCents));
    }
    y += 4;
    row("Total", money(invoice.totalCents), true);
    if (invoice.kind === "simplified") {
      doc.font("Helvetica").fontSize(9).fillColor(MUTED).text("IVA incluido.", totalsX, y);
    }

    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(MUTED)
      .text("Generada con hostar.ia", left, doc.page.height - 70, { width, align: "center" });
    doc.end();
  });
