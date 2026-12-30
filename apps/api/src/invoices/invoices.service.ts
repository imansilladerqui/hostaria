import {
  formatReservationCode,
  INVOICE_SERIES,
  type Invoice,
  type InvoiceKind,
  type InvoiceLine,
  type InvoiceSummary,
  type IssueInvoiceInput,
  invoiceCode,
  type RectifyInvoiceInput,
  type ReservationInvoices,
  SIMPLIFIED_LIMIT_CENTS,
  todayIn,
} from "@hostaria/shared";
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { asc, between, desc, eq, inArray, or, sql } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { type Database, DB } from "../db/client.js";
import type { Transaction } from "../db/hotelScope.js";
import {
  hotels,
  invoiceCounters,
  invoiceLines,
  invoices,
  reservationNights,
  reservations,
  rooms,
  roomTypes,
} from "../db/schema.js";
import { accommodationLines, taxBreakdown } from "./invoiceLines.js";

type InvoiceRow = typeof invoices.$inferSelect;

const notFound = () => new NotFoundException(apiError("invoiceNotFound", "Factura no encontrada"));

const reservationNotFound = () =>
  new NotFoundException(apiError("reservationNotFound", "Reserva no encontrada"));

/**
 * Facturas. Todo pasa en la transacción de la petición, que ya está acotada al
 * hotel: aquí no se llama a nadie de fuera.
 */
@Injectable()
export class InvoicesService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async forReservation(hotelId: string, reservationId: string): Promise<ReservationInvoices> {
    const [reservation] = await this.db
      .select({
        code: reservations.code,
        status: reservations.status,
        totalCents: reservations.totalCents,
        guestName: reservations.guestName,
      })
      .from(reservations)
      .where(eq(reservations.id, reservationId));
    if (!reservation) throw reservationNotFound();
    const rows = await this.db
      .select()
      .from(invoices)
      .where(eq(invoices.reservationId, reservationId))
      .orderBy(asc(invoices.createdAt));
    const pendingCents = invoiceable(reservation) - net(rows);
    return {
      invoices: await this.summaries(hotelId, rows),
      pendingCents,
      simplifiedAllowed: pendingCents > 0 && pendingCents <= SIMPLIFIED_LIMIT_CENTS,
      guestName: reservation.guestName,
    };
  }

  /**
   * Emite la factura de la reserva. La reserva se bloquea (FOR UPDATE): dos clics a la vez no
   * crean dos facturas, el segundo ve la primera y recibe `alreadyInvoiced`.
   */
  async issue(
    hotelId: string,
    userId: string,
    reservationId: string,
    input: IssueInvoiceInput,
  ): Promise<Invoice> {
    const tx = this.db as unknown as Transaction;
    const [reservation] = await tx
      .select({
        id: reservations.id,
        code: reservations.code,
        status: reservations.status,
        totalCents: reservations.totalCents,
        roomTypeId: reservations.roomTypeId,
        roomId: reservations.roomId,
      })
      .from(reservations)
      .where(eq(reservations.id, reservationId))
      .for("update");
    if (!reservation) throw reservationNotFound();
    if (reservation.status === "cancelled") {
      throw new ConflictException(
        apiError("notInvoiceable", "Una reserva cancelada no se factura desde aquí"),
      );
    }
    const existing = await tx
      .select({ totalCents: invoices.totalCents })
      .from(invoices)
      .where(eq(invoices.reservationId, reservationId));
    if (net(existing) !== 0) {
      throw new ConflictException(
        apiError("alreadyInvoiced", "La reserva ya tiene factura: rectifícala para emitir otra"),
      );
    }
    if (reservation.totalCents <= 0) {
      throw new ConflictException(apiError("nothingToInvoice", "No hay importe que facturar"));
    }
    if (input.kind === "simplified" && reservation.totalCents > SIMPLIFIED_LIMIT_CENTS) {
      throw new UnprocessableEntityException(
        apiError("simplifiedLimit", "Por encima de 400 € la factura tiene que ser completa", {
          limitCents: SIMPLIFIED_LIMIT_CENTS,
        }),
      );
    }

    const hotel = await this.hotel(tx, hotelId);
    if (input.kind === "complete" && !hotel.address.trim()) {
      throw new ConflictException(
        apiError("hotelAddressMissing", "Falta el domicilio fiscal del hotel en Ajustes"),
      );
    }
    const [type] = await tx
      .select({ code: roomTypes.code, name: roomTypes.name })
      .from(roomTypes)
      .where(eq(roomTypes.id, reservation.roomTypeId));
    const [room] = reservation.roomId
      ? await tx
          .select({ number: rooms.number })
          .from(rooms)
          .where(eq(rooms.id, reservation.roomId))
      : [];
    const nights = await tx
      .select({ date: reservationNights.date, amountCents: reservationNights.amountCents })
      .from(reservationNights)
      .where(eq(reservationNights.reservationId, reservationId))
      .orderBy(asc(reservationNights.date));
    const lines = accommodationLines(
      {
        typeCode: type?.code ?? "—",
        typeName: type?.name ?? "Habitación",
        roomNumber: room?.number ?? null,
      },
      nights,
    );

    const id = await this.insert(tx, hotelId, {
      kind: input.kind,
      reservationId,
      userId,
      hotel,
      recipient:
        input.kind === "complete"
          ? {
              name: input.recipient.name,
              taxId: input.recipient.taxId.toUpperCase(),
              address: input.recipient.address,
              country: input.recipient.country,
            }
          : null,
      lines,
      rectifies: null,
    });
    return this.get(hotelId, id);
  }

  /**
   * Rectifica una factura entera: otra factura, serie R, con las mismas líneas en negativo y
   * el motivo. La original no se toca (no se puede: la base no deja).
   */
  async rectify(
    hotelId: string,
    userId: string,
    invoiceId: string,
    input: RectifyInvoiceInput,
  ): Promise<Invoice> {
    const tx = this.db as unknown as Transaction;
    const [original] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId));
    if (!original) throw notFound();
    // Se bloquea la reserva, no la factura: el rol de la aplicación no tiene UPDATE sobre
    // invoices, y FOR UPDATE lo exige. Además serializa con «emitir» sobre la misma reserva.
    await tx
      .select({ id: reservations.id })
      .from(reservations)
      .where(eq(reservations.id, original.reservationId))
      .for("update");
    if (original.kind === "rectifying") {
      throw new ConflictException(
        apiError("notRectifiable", "Una rectificativa no se rectifica: emite otra factura"),
      );
    }
    const [already] = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(eq(invoices.rectifies, invoiceId));
    if (already) {
      throw new ConflictException(apiError("alreadyRectified", "Esta factura ya está rectificada"));
    }
    const lines = await tx
      .select()
      .from(invoiceLines)
      .where(eq(invoiceLines.invoiceId, invoiceId))
      .orderBy(asc(invoiceLines.position));
    const hotel = await this.hotel(tx, hotelId);
    const id = await this.insert(tx, hotelId, {
      kind: "rectifying",
      reservationId: original.reservationId,
      userId,
      hotel,
      recipient: original.recipientName
        ? {
            name: original.recipientName,
            taxId: original.recipientTaxId,
            address: original.recipientAddress,
            country: original.recipientCountry,
          }
        : null,
      lines: lines.map((line) => ({
        description: line.description,
        quantity: -line.quantity,
        unitCents: line.unitCents,
        totalCents: -line.totalCents,
        taxRateBp: line.taxRateBp,
      })),
      rectifies: { id: original.id, reason: input.reason },
    });
    return this.get(hotelId, id);
  }

  async get(hotelId: string, id: string): Promise<Invoice> {
    const [row] = await this.db.select().from(invoices).where(eq(invoices.id, id));
    if (!row) throw notFound();
    const lines = await this.db
      .select()
      .from(invoiceLines)
      .where(eq(invoiceLines.invoiceId, id))
      .orderBy(asc(invoiceLines.position));
    const [summary] = await this.summaries(hotelId, [row]);
    if (!summary) throw notFound();
    const shaped: InvoiceLine[] = lines.map((line) => ({
      description: line.description,
      quantity: line.quantity,
      unitCents: line.unitCents,
      totalCents: line.totalCents,
      taxRateBp: line.taxRateBp,
    }));
    return {
      id: row.id,
      code: summary.code,
      kind: row.kind,
      issueDate: row.issueDate,
      reservationId: row.reservationId,
      reservationCode: summary.reservationCode,
      issuer: {
        name: row.issuerName,
        taxId: row.issuerTaxId,
        address: row.issuerAddress || null,
        country: "ES",
      },
      recipient: row.recipientName
        ? {
            name: row.recipientName,
            taxId: row.recipientTaxId,
            address: row.recipientAddress,
            country: row.recipientCountry,
          }
        : null,
      lines: shaped,
      taxes: taxBreakdown(shaped),
      baseCents: row.baseCents,
      taxCents: row.taxCents,
      totalCents: row.totalCents,
      currency: row.currency,
      rectifies: summary.rectifies,
      reason: row.reason,
      rectifiedBy: summary.rectifiedBy,
    };
  }

  /** Las facturas emitidas entre dos fechas (incluidas), las más nuevas primero. */
  async list(hotelId: string, from: string, to: string): Promise<InvoiceSummary[]> {
    const rows = await this.db
      .select()
      .from(invoices)
      .where(between(invoices.issueDate, from, to))
      .orderBy(desc(invoices.issueDate), desc(invoices.createdAt));
    return this.summaries(hotelId, rows);
  }

  /** Para el CSV de la gestoría: las facturas del periodo, cada una con sus líneas. */
  async withLines(hotelId: string, from: string, to: string) {
    const rows = await this.db
      .select()
      .from(invoices)
      .where(between(invoices.issueDate, from, to))
      .orderBy(asc(invoices.series), asc(invoices.year), asc(invoices.number));
    const lines =
      rows.length === 0
        ? []
        : await this.db
            .select({
              invoiceId: invoiceLines.invoiceId,
              totalCents: invoiceLines.totalCents,
              taxRateBp: invoiceLines.taxRateBp,
            })
            .from(invoiceLines)
            .where(
              inArray(
                invoiceLines.invoiceId,
                rows.map((row) => row.id),
              ),
            );
    const summaries = await this.summaries(hotelId, rows);
    return rows.map((row, index) => ({
      row,
      summary: summaries[index] as InvoiceSummary,
      taxes: taxBreakdown(lines.filter((line) => line.invoiceId === row.id)),
    }));
  }

  // ── Internos ──────────────────────────────────────────────────────────────────────────

  private async hotel(tx: Transaction, hotelId: string) {
    const [hotel] = await tx
      .select({
        legalName: hotels.legalName,
        taxId: hotels.taxId,
        address: hotels.address,
        timezone: hotels.timezone,
        currency: hotels.currency,
      })
      .from(hotels)
      .where(eq(hotels.id, hotelId));
    if (!hotel) throw new NotFoundException(apiError("hotelNotFound", "Hotel no encontrado"));
    return hotel;
  }

  /**
   * El número sale del contador de la serie y el año, en esta misma transacción. El UPSERT
   * bloquea la fila hasta el commit: otra factura de la misma serie espera su turno. Si algo
   * falla después, el rollback deshace el incremento y el número no se pierde.
   */
  private async nextNumber(tx: Transaction, hotelId: string, series: string, year: number) {
    const [counter] = await tx
      .insert(invoiceCounters)
      .values({ hotelId, series, year, lastNumber: 1 })
      .onConflictDoUpdate({
        target: [invoiceCounters.hotelId, invoiceCounters.series, invoiceCounters.year],
        set: { lastNumber: sql`${invoiceCounters.lastNumber} + 1` },
      })
      .returning({ number: invoiceCounters.lastNumber });
    if (!counter) throw new Error("El contador de facturas no devolvió número");
    return counter.number;
  }

  private async insert(
    tx: Transaction,
    hotelId: string,
    draft: {
      kind: InvoiceKind;
      reservationId: string;
      userId: string;
      hotel: Awaited<ReturnType<InvoicesService["hotel"]>>;
      recipient: {
        name: string;
        taxId: string | null;
        address: string | null;
        country: string | null;
      } | null;
      lines: InvoiceLine[];
      rectifies: { id: string; reason: string } | null;
    },
  ) {
    const issueDate = todayIn(draft.hotel.timezone);
    const year = Number(issueDate.slice(0, 4));
    const series = INVOICE_SERIES[draft.kind];
    const number = await this.nextNumber(tx, hotelId, series, year);
    const taxes = taxBreakdown(draft.lines);
    const baseCents = taxes.reduce((sum, tax) => sum + tax.baseCents, 0);
    const taxCents = taxes.reduce((sum, tax) => sum + tax.taxCents, 0);
    const [created] = await tx
      .insert(invoices)
      .values({
        hotelId,
        reservationId: draft.reservationId,
        kind: draft.kind,
        series,
        year,
        number,
        issueDate,
        issuerName: draft.hotel.legalName,
        issuerTaxId: draft.hotel.taxId,
        issuerAddress: draft.hotel.address,
        recipientName: draft.recipient?.name ?? null,
        recipientTaxId: draft.recipient?.taxId ?? null,
        recipientAddress: draft.recipient?.address ?? null,
        recipientCountry: draft.recipient?.country ?? null,
        baseCents,
        taxCents,
        totalCents: baseCents + taxCents,
        currency: draft.hotel.currency,
        rectifies: draft.rectifies?.id ?? null,
        reason: draft.rectifies?.reason ?? null,
        createdBy: draft.userId,
      })
      .returning({ id: invoices.id });
    if (!created) throw new Error("No se pudo emitir la factura");
    await tx.insert(invoiceLines).values(
      draft.lines.map((line, position) => ({
        hotelId,
        invoiceId: created.id,
        position,
        ...line,
      })),
    );
    return created.id;
  }

  private async summaries(_hotelId: string, rows: InvoiceRow[]): Promise<InvoiceSummary[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const related = await this.db
      .select({
        id: invoices.id,
        series: invoices.series,
        year: invoices.year,
        number: invoices.number,
        rectifies: invoices.rectifies,
      })
      .from(invoices)
      .where(
        or(
          inArray(invoices.rectifies, ids),
          inArray(
            invoices.id,
            rows.flatMap((row) => (row.rectifies ? [row.rectifies] : [])),
          ),
        ),
      );
    const codeOf = (row: { series: string; year: number; number: number }) =>
      invoiceCode(row.series, row.year, row.number);
    const reservationCodes = new Map(
      (
        await this.db
          .select({ id: reservations.id, code: reservations.code })
          .from(reservations)
          .where(inArray(reservations.id, [...new Set(rows.map((row) => row.reservationId))]))
      ).map((row) => [row.id, formatReservationCode(row.code)]),
    );
    return rows.map((row) => {
      const original = row.rectifies ? related.find((other) => other.id === row.rectifies) : null;
      const correction = related.find((other) => other.rectifies === row.id);
      return {
        id: row.id,
        code: codeOf(row),
        kind: row.kind,
        issueDate: row.issueDate,
        reservationId: row.reservationId,
        reservationCode: reservationCodes.get(row.reservationId) ?? "—",
        totalCents: row.totalCents,
        currency: row.currency,
        recipientName: row.recipientName,
        recipientTaxId: row.recipientTaxId,
        rectifies: original ? { id: original.id, code: codeOf(original) } : null,
        rectifiedBy: correction ? { id: correction.id, code: codeOf(correction) } : null,
      };
    });
  }
}

/** Lo que se factura de una reserva: la estancia, salvo que esté cancelada. */
const invoiceable = (reservation: { status: string; totalCents: number }) =>
  reservation.status === "cancelled" ? 0 : reservation.totalCents;

/** Lo facturado neto: facturas menos rectificativas (que van en negativo). */
const net = (rows: { totalCents: number }[]) => rows.reduce((sum, row) => sum + row.totalCents, 0);
