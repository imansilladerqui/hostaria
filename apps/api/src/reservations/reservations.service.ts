import {
  type CreateReservationInput,
  cancellationFee,
  formatReservationCode,
  type IsoDate,
  type MoveReservationInput,
  quoteStay,
  type Reservation,
  type ReservationDetail,
  type ReservationsQuery,
  stayNights,
  todayIn,
  type UpdateReservationInput,
} from "@hostaria/shared";
import {
  ConflictException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from "@nestjs/common";
import { and, asc, between, eq, gt, lt, sql } from "drizzle-orm";
import { ChannelOutbox } from "../channels/channelOutbox.js";
import { apiError } from "../common/apiError.js";
import { type Database, DB } from "../db/client.js";
import {
  cancellationPolicies,
  dailyRates,
  hotels,
  ratePlans,
  reservationNights,
  reservations,
} from "../db/schema.js";
import { type ImportedHolder, linkImportedHolder } from "../guests/importedHolder.js";
import { assertAvailable, fullNights, lockRoomType, type Transaction } from "./availability.js";
import { lockReservation, reservationNotFound } from "./lockReservation.js";

type ReservationRow = typeof reservations.$inferSelect;

/**
 * Para las reservas que llegan ya vendidas por otro (un portal, una importación): el precio es
 * el que pagó el huésped allí, y si el tipo está lleno se guarda igual y se avisa. Rechazarla
 * no deshace la venta: solo la saca de la vista de recepción.
 */
export type ExternalStay = {
  totalCents: number;
  /** La última revisión aplicada del portal (null en importaciones). */
  revision: number | null;
};

/** El precio de fuera, repartido por noches: el resto de céntimos va en la última. */
const splitTotal = (nights: IsoDate[], totalCents: number) => {
  const base = Math.floor(totalCents / nights.length);
  return nights.map((date, index) => ({
    date,
    amountCents: index === nights.length - 1 ? totalCents - base * (nights.length - 1) : base,
  }));
};

const toReservation = (row: ReservationRow): Reservation => ({
  id: row.id,
  code: formatReservationCode(row.code),
  status: row.status,
  source: row.source,
  externalRef: row.externalRef,
  roomTypeId: row.roomTypeId,
  roomId: row.roomId,
  ratePlanId: row.ratePlanId,
  checkIn: row.checkIn,
  checkOut: row.checkOut,
  nights: stayNights(row.checkIn, row.checkOut).length,
  adults: row.adults,
  children: row.children,
  guestName: row.guestName,
  guestEmail: row.guestEmail,
  guestPhone: row.guestPhone,
  onlineCheckinAt: row.onlineCheckinAt?.toISOString() ?? null,
  payment: row.paidAt ? "paid" : row.paymentDueAt ? "pending" : "none",
  notes: row.notes,
  totalCents: row.totalCents,
  cancellationFeeCents: row.cancellationFeeCents,
  cancelledAt: row.cancelledAt?.toISOString() ?? null,
});

@Injectable()
export class ReservationsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly channels: ChannelOutbox,
  ) {}

  /** Reservas que ocupan alguna noche del rango (canceladas incluidas, con su estado). */
  async list(hotelId: string, { from, to }: ReservationsQuery): Promise<Reservation[]> {
    const rows = await this.db
      .select()
      .from(reservations)
      .where(
        and(
          eq(reservations.hotelId, hotelId),
          lt(reservations.checkIn, sql`${to}::date + 1`),
          gt(reservations.checkOut, from),
        ),
      )
      .orderBy(asc(reservations.checkIn), asc(reservations.code));
    return rows.map(toReservation);
  }

  async get(
    hotelId: string,
    id: string,
    tx: Database | Transaction = this.db,
  ): Promise<ReservationDetail> {
    const [row] = await tx
      .select()
      .from(reservations)
      .where(and(eq(reservations.id, id), eq(reservations.hotelId, hotelId)));
    if (!row) throw reservationNotFound();
    const nightly = await tx
      .select({ date: reservationNights.date, amountCents: reservationNights.amountCents })
      .from(reservationNights)
      .where(eq(reservationNights.reservationId, id))
      .orderBy(asc(reservationNights.date));
    return {
      ...toReservation(row),
      nightly,
      cancellationPolicy: {
        freeCancellationDays: row.cancellationFreeDays,
        penalty: row.cancellationPenalty,
      },
    };
  }

  /**
   * Con `external`, la reserva ya está vendida fuera: se guarda aunque el tipo esté lleno y
   * `overbooked` dice qué noches se pasan. Sin él, una noche llena es un 409.
   */
  async create(
    hotelId: string,
    input: CreateReservationInput,
    external?: ExternalStay,
  ): Promise<ReservationDetail & { overbooked: IsoDate[] }> {
    return this.db.transaction(async (tx) => {
      const { id, overbooked } = await this.insert(tx, hotelId, input, external);
      await this.channels.markDirty(tx, hotelId, input.roomTypeId, input.checkIn, input.checkOut);
      return { ...(await this.get(hotelId, id, tx)), overbooked };
    });
  }

  /**
   * Para importar miles de reservas: la misma alta (mismas comprobaciones y precios), sin leer
   * la ficha entera al terminar ni avisar a los portales una por una. Quien importa avisa una
   * vez por tipo al final, con `markImported`.
   */
  createImported(
    hotelId: string,
    input: CreateReservationInput,
    external: ExternalStay,
    holder?: ImportedHolder,
  ) {
    return this.db.transaction(async (tx) => {
      const { id, code, overbooked } = await this.insert(tx, hotelId, input, external);
      // Del Excel de otro programa: el titular pasa a Huéspedes con su nombre y contacto.
      if (holder) await linkImportedHolder(tx, hotelId, id, holder);
      return { id, code: formatReservationCode(code), overbooked };
    });
  }

  /** Una reserva importada antes, sin ficha de huésped: se le crea ahora. */
  linkHolder(hotelId: string, reservationId: string, holder: ImportedHolder) {
    return this.db.transaction((tx) => linkImportedHolder(tx, hotelId, reservationId, holder));
  }

  /** Un solo aviso a los portales por tipo, del primer al último día importado. */
  async markImported(
    hotelId: string,
    stays: { roomTypeId: string; checkIn: IsoDate; checkOut: IsoDate }[],
  ) {
    const ranges = new Map<string, { from: IsoDate; to: IsoDate }>();
    for (const stay of stays) {
      const range = ranges.get(stay.roomTypeId);
      ranges.set(stay.roomTypeId, {
        from: range && range.from < stay.checkIn ? range.from : stay.checkIn,
        to: range && range.to > stay.checkOut ? range.to : stay.checkOut,
      });
    }
    for (const [roomTypeId, { from, to }] of ranges) {
      await this.channels.markDirty(this.db, hotelId, roomTypeId, from, to);
    }
  }

  private async insert(
    tx: Transaction,
    hotelId: string,
    input: CreateReservationInput,
    external?: ExternalStay,
  ) {
    const type = await lockRoomType(tx, hotelId, input.roomTypeId);
    this.assertSellable(type, input.adults + input.children, !external);
    const plan = await this.findRatePlan(tx, hotelId, input.ratePlanId);
    let overbooked: IsoDate[] = [];
    if (external) overbooked = await fullNights(tx, input);
    else await assertAvailable(tx, input);
    const quote = external
      ? {
          totalCents: external.totalCents,
          nightly: splitTotal(stayNights(input.checkIn, input.checkOut), external.totalCents),
        }
      : await this.quote(tx, plan.id, input.roomTypeId, input.checkIn, input.checkOut);
    const code = await this.nextCode(tx, hotelId);

    const [row] = await tx
      .insert(reservations)
      .values({
        ...input,
        hotelId,
        code,
        externalRevision: external?.revision ?? null,
        totalCents: quote.totalCents,
        cancellationFreeDays: plan.freeCancellationDays,
        cancellationPenalty: plan.penalty,
      })
      .returning({ id: reservations.id });
    if (!row) throw new Error("INSERT sin fila devuelta");
    await tx
      .insert(reservationNights)
      .values(quote.nightly.map((night) => ({ reservationId: row.id, ...night })));
    return { id: row.id, code, overbooked };
  }

  async update(
    hotelId: string,
    id: string,
    input: UpdateReservationInput,
  ): Promise<ReservationDetail> {
    return this.db.transaction(async (tx) => {
      const current = await lockReservation(tx, hotelId, id);
      if (current.status === "cancelled" || current.status === "checked_out") {
        throw new ConflictException(
          apiError("reservationLocked", "Esta reserva ya no se puede modificar"),
        );
      }
      if (input.adults !== undefined || input.children !== undefined) {
        const type = await lockRoomType(tx, hotelId, current.roomTypeId);
        this.assertSellable(
          type,
          (input.adults ?? current.adults) + (input.children ?? current.children),
          false,
        );
      }
      await tx
        .update(reservations)
        .set({ ...input, updatedAt: new Date() })
        // El hotel también en el WHERE: si un día falta el bloqueo previo, no se toca otro hotel.
        .where(and(eq(reservations.id, id), eq(reservations.hotelId, hotelId)));
      return this.get(hotelId, id, tx);
    });
  }

  /**
   * Mover fechas o tipo recalcula el precio con las tarifas de hoy (el huésped acepta una
   * estancia nueva). Cambiar solo de habitación, dentro del mismo tipo, conserva el precio.
   */
  async move(
    hotelId: string,
    id: string,
    input: MoveReservationInput,
    external?: ExternalStay,
  ): Promise<ReservationDetail & { overbooked: IsoDate[] }> {
    return this.db.transaction(async (tx) => {
      const current = await lockReservation(tx, hotelId, id);
      if (current.status === "cancelled" || current.status === "checked_out") {
        throw new ConflictException(
          apiError("reservationNotMovable", "Esta reserva ya no se puede mover"),
        );
      }
      const next = {
        checkIn: input.checkIn ?? current.checkIn,
        checkOut: input.checkOut ?? current.checkOut,
        roomTypeId: input.roomTypeId ?? current.roomTypeId,
      };
      if (current.status === "checked_in" && next.checkIn !== current.checkIn) {
        throw new ConflictException(
          apiError(
            "guestArrived",
            "El huésped ya llegó: solo se puede cambiar la salida o la habitación",
          ),
        );
      }
      if (next.checkOut <= next.checkIn) {
        throw new UnprocessableEntityException(
          apiError("checkOutBeforeCheckIn", "La salida va después de la llegada"),
        );
      }
      const typeChanged = next.roomTypeId !== current.roomTypeId;
      const staysChanged =
        typeChanged || next.checkIn !== current.checkIn || next.checkOut !== current.checkOut;
      // Cambiar de tipo deja la reserva sin habitación, salvo que digas cuál.
      const roomId =
        input.roomId !== undefined ? input.roomId : typeChanged ? null : current.roomId;

      let totalCents = current.totalCents;
      let overbooked: IsoDate[] = [];
      if (staysChanged || external) {
        const type = await lockRoomType(tx, hotelId, next.roomTypeId);
        this.assertSellable(type, current.adults + current.children, !external);
        if (external) overbooked = await fullNights(tx, { ...next, ignoreReservationId: id });
        else await assertAvailable(tx, { ...next, ignoreReservationId: id });
        const quote = external
          ? {
              totalCents: external.totalCents,
              nightly: splitTotal(stayNights(next.checkIn, next.checkOut), external.totalCents),
            }
          : await this.quote(tx, current.ratePlanId, next.roomTypeId, next.checkIn, next.checkOut);
        totalCents = quote.totalCents;
        await tx.delete(reservationNights).where(eq(reservationNights.reservationId, id));
        await tx
          .insert(reservationNights)
          .values(quote.nightly.map((night) => ({ reservationId: id, ...night })));
      }
      // Si la habitación ya está ocupada esas noches, la restricción de exclusión lo rechaza (409).
      await tx
        .update(reservations)
        .set({
          ...next,
          roomId,
          totalCents,
          ...(external ? { externalRevision: external.revision } : {}),
          updatedAt: new Date(),
        })
        // El hotel también en el WHERE: si un día falta el bloqueo previo, no se toca otro hotel.
        .where(and(eq(reservations.id, id), eq(reservations.hotelId, hotelId)));
      if (staysChanged) {
        // Se libera lo de antes y se ocupa lo nuevo: los dos tramos cambian en los portales.
        await this.channels.markDirty(
          tx,
          hotelId,
          current.roomTypeId,
          current.checkIn,
          current.checkOut,
        );
        await this.channels.markDirty(tx, hotelId, next.roomTypeId, next.checkIn, next.checkOut);
      }
      return { ...(await this.get(hotelId, id, tx)), overbooked };
    });
  }

  async cancel(hotelId: string, id: string): Promise<ReservationDetail> {
    return this.db.transaction(async (tx) => {
      const current = await lockReservation(tx, hotelId, id);
      if (current.status !== "confirmed") {
        throw new ConflictException(
          apiError(
            "cancelNotAllowed",
            "Solo se cancela una reserva confirmada que aún no ha llegado",
          ),
        );
      }
      const [hotel] = await tx
        .select({ timezone: hotels.timezone })
        .from(hotels)
        .where(eq(hotels.id, hotelId));
      const { nightly } = await this.get(hotelId, id, tx);
      const fee = cancellationFee(
        {
          checkIn: current.checkIn,
          freeCancellationDays: current.cancellationFreeDays,
          penalty: current.cancellationPenalty,
          nightly,
        },
        todayIn(hotel?.timezone ?? "Europe/Madrid"),
      );
      await tx
        .update(reservations)
        .set({
          status: "cancelled",
          cancelledAt: new Date(),
          cancellationFeeCents: fee,
          updatedAt: new Date(),
        })
        // El hotel también en el WHERE: si un día falta el bloqueo previo, no se toca otro hotel.
        .where(and(eq(reservations.id, id), eq(reservations.hotelId, hotelId)));
      await this.channels.markDirty(
        tx,
        hotelId,
        current.roomTypeId,
        current.checkIn,
        current.checkOut,
      );
      return this.get(hotelId, id, tx);
    });
  }

  /** Una reserva online que no se llegó a pagar: se libera la habitación, sin penalización. */
  releaseUnpaid(hotelId: string, id: string) {
    return this.db.transaction(async (tx) => {
      const current = await lockReservation(tx, hotelId, id);
      if (current.status !== "confirmed" || current.paidAt) return;
      await tx
        .update(reservations)
        .set({
          status: "cancelled",
          cancelledAt: new Date(),
          paymentDueAt: null,
          updatedAt: new Date(),
        })
        .where(and(eq(reservations.id, id), eq(reservations.hotelId, hotelId)));
      await this.channels.markDirty(
        tx,
        hotelId,
        current.roomTypeId,
        current.checkIn,
        current.checkOut,
      );
    });
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  private assertSellable(
    type: { maxOccupancy: number; active: boolean },
    guests: number,
    mustBeActive = true,
  ) {
    if (mustBeActive && !type.active) {
      throw new UnprocessableEntityException(
        apiError("roomTypeNotForSale", "Ese tipo de habitación no está a la venta"),
      );
    }
    if (guests > type.maxOccupancy) {
      throw new UnprocessableEntityException(
        apiError("tooManyGuests", `Ese tipo admite como mucho ${type.maxOccupancy} personas`, {
          max: type.maxOccupancy,
        }),
      );
    }
  }

  private async findRatePlan(tx: Transaction, hotelId: string, ratePlanId: string) {
    const [plan] = await tx
      .select({
        id: ratePlans.id,
        active: ratePlans.active,
        freeCancellationDays: cancellationPolicies.freeCancellationDays,
        penalty: cancellationPolicies.penalty,
      })
      .from(ratePlans)
      .innerJoin(cancellationPolicies, eq(cancellationPolicies.id, ratePlans.cancellationPolicyId))
      .where(and(eq(ratePlans.id, ratePlanId), eq(ratePlans.hotelId, hotelId)));
    if (!plan)
      throw new UnprocessableEntityException(
        apiError("ratePlanMissing", "El plan de tarifa no existe en este hotel"),
      );
    if (!plan.active)
      throw new UnprocessableEntityException(
        apiError("ratePlanNotForSale", "Ese plan de tarifa no está a la venta"),
      );
    return plan;
  }

  private async quote(
    tx: Transaction,
    ratePlanId: string,
    roomTypeId: string,
    checkIn: IsoDate,
    checkOut: IsoDate,
  ) {
    const nights = stayNights(checkIn, checkOut);
    const rows = await tx
      .select({
        date: dailyRates.date,
        amountCents: dailyRates.amountCents,
        minStay: dailyRates.minStay,
      })
      .from(dailyRates)
      .where(
        and(
          eq(dailyRates.ratePlanId, ratePlanId),
          eq(dailyRates.roomTypeId, roomTypeId),
          between(dailyRates.date, checkIn, nights.at(-1) ?? checkIn),
        ),
      );
    const quote = quoteStay(nights, new Map(rows.map((row) => [row.date, row])));
    if (quote.ok) return quote;
    if (quote.reason === "missing_rates") {
      throw new UnprocessableEntityException(
        apiError("missingRates", "No hay precio para alguna noche", { nights: quote.dates }),
      );
    }
    throw new UnprocessableEntityException(
      apiError("minStay", `La estancia mínima desde esa fecha es de ${quote.minStay} noches`, {
        minStay: quote.minStay,
      }),
    );
  }

  /**
   * El número R-0001… sale de un contador por hotel: UPDATE … RETURNING es atómico.
   * Se pide al FINAL de la transacción, cuando ya sabemos que hay sitio y precio: el bloqueo
   * de la fila del hotel dura solo el INSERT y el COMMIT.
   *
   * Va con `tx`, no con `this.db`. Pedirlo por otra conexión con la transacción abierta
   * puede agotar el pool: con 10 conexiones y 10 transacciones esperando el mismo bloqueo,
   * la que lo tiene nunca consigue la conexión extra y todo se queda parado.
   *
   * Orden de bloqueos, siempre el mismo: tipo de habitación y después hotel. Si dos
   * transacciones bloquean en orden distinto, cada una espera a la otra (deadlock).
   */
  private async nextCode(tx: Transaction, hotelId: string) {
    const [row] = await tx
      .update(hotels)
      .set({ reservationSeq: sql`${hotels.reservationSeq} + 1` })
      .where(eq(hotels.id, hotelId))
      .returning({ code: hotels.reservationSeq });
    if (!row) throw new Error("Hotel no encontrado al numerar la reserva");
    return row.code;
  }
}
