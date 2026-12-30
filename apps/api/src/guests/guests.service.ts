import {
  type CheckInInput,
  checkInProblem,
  checkOutDate,
  formatReservationCode,
  type Guest,
  type GuestInput,
  type GuestPage,
  type GuestSummary,
  type GuestsPageQuery,
  type GuestUpdate,
  guestRecordProblem,
  type ReservationDetail,
  type ReservationGuests,
  todayIn,
  travellerProblems,
} from "@hostaria/shared";
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { type Database, DB } from "../db/client.js";
import type { Transaction } from "../db/hotelScope.js";
import {
  guests,
  hotels,
  reservationGuests,
  reservationNights,
  reservations,
} from "../db/schema.js";
import { lockReservation, reservationNotFound } from "../reservations/lockReservation.js";
import { ReservationsService } from "../reservations/reservations.service.js";

type GuestRow = typeof guests.$inferSelect;

const toGuest = (row: GuestRow): Guest => ({
  id: row.id,
  firstName: row.firstName,
  lastName1: row.lastName1,
  lastName2: row.lastName2,
  birthDate: row.birthDate,
  sex: row.sex,
  nationality: row.nationality,
  documentType: row.documentType,
  documentNumber: row.documentNumber,
  documentSupport: row.documentSupport,
  email: row.email,
  phone: row.phone,
  address: row.address,
  city: row.city,
  postalCode: row.postalCode,
  country: row.country,
  anonymized: row.anonymizedAt !== null,
});

const guestNotFound = () =>
  new NotFoundException(apiError("guestNotFound", "Huésped no encontrado"));

/**
 * Huéspedes, check-in y check-out. Va aparte de Reservas porque tiene otra razón para
 * cambiar: los datos de las personas, no lo que se vende.
 */
@Injectable()
export class GuestsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly reservations: ReservationsService,
  ) {}

  /** La ficha completa de un huésped: para editarla. */
  async get(hotelId: string, id: string): Promise<Guest> {
    const [row] = await this.db
      .select()
      .from(guests)
      .where(and(eq(guests.id, id), eq(guests.hotelId, hotelId)));
    if (!row) throw guestNotFound();
    return toGuest(row);
  }

  /**
   * Cambia solo lo que viene. El documento se comprueba con la ficha ya combinada: añadir el
   * número a una ficha que ya tenía «DNI» vale.
   */
  async update(hotelId: string, id: string, patch: GuestUpdate): Promise<Guest> {
    const current = await this.get(hotelId, id);
    if (current.anonymized)
      throw new ConflictException(
        apiError("guestAnonymized", "Esta ficha se anonimizó al cumplir el plazo legal"),
      );
    const merged = { ...current, ...patch };
    // Quitar el tipo de documento quita también el número.
    if (patch.documentType === null && !("documentNumber" in patch)) merged.documentNumber = null;
    const problem = guestRecordProblem(merged);
    if (problem)
      throw new UnprocessableEntityException(
        apiError(
          problem,
          problem === "documentInvalid"
            ? "El número de documento no es válido (revisa la letra)"
            : "Indica tipo y número de documento, o ninguno de los dos",
        ),
      );
    const { id: _, anonymized: __, ...fields } = merged;
    const [row] = await this.db
      .update(guests)
      .set({ ...fields, updatedAt: new Date() })
      .where(and(eq(guests.id, id), eq(guests.hotelId, hotelId)))
      .returning();
    if (!row) throw guestNotFound();
    return toGuest(row);
  }

  /** Buscar por nombre, apellidos o documento. Sin texto, los últimos que se alojaron. */
  async search(hotelId: string, q: string): Promise<GuestSummary[]> {
    return (await this.list(hotelId, q, 50, 0)).guests;
  }

  /** El registro completo, por páginas, con el total de esa búsqueda. `size` 0 = todos. */
  page(hotelId: string, query: GuestsPageQuery): Promise<GuestPage> {
    return query.size === 0
      ? this.list(hotelId, query.q, null, 0)
      : this.list(hotelId, query.q, query.size, (query.page - 1) * query.size);
  }

  private async list(
    hotelId: string,
    q: string,
    limit: number | null,
    offset: number,
  ): Promise<GuestPage> {
    const pattern = `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
    // Escapado también: un «%» en el documento no debe convertirse en comodín.
    const document = q
      .replace(/[\s.-]/g, "")
      .toUpperCase()
      .replace(/[\\%_]/g, (char) => `\\${char}`);
    const stays = this.db
      .select({
        guestId: reservationGuests.guestId,
        stays: sql<number>`count(*)::int`.as("stays"),
        lastCheckIn: sql<string>`max(${reservations.checkIn})`.as("last_check_in"),
      })
      .from(reservationGuests)
      .innerJoin(reservations, eq(reservations.id, reservationGuests.reservationId))
      .groupBy(reservationGuests.guestId)
      .as("stays");
    const rows = await this.db
      .select({
        guest: {
          id: guests.id,
          firstName: guests.firstName,
          lastName1: guests.lastName1,
          lastName2: guests.lastName2,
          nationality: guests.nationality,
          documentType: guests.documentType,
          documentNumber: guests.documentNumber,
          anonymized: sql<boolean>`${guests.anonymizedAt} is not null`,
        },
        stays: stays.stays,
        lastCheckIn: stays.lastCheckIn,
        // El total de la búsqueda en la misma consulta, sin otra vuelta a la base.
        total: sql<number>`count(*) over ()::int`,
      })
      .from(guests)
      .leftJoin(stays, eq(stays.guestId, guests.id))
      .where(
        and(
          eq(guests.hotelId, hotelId),
          q
            ? or(
                // unaccent: «garcia» encuentra «García». Recepción no escribe tildes con prisa.
                sql`unaccent(${guests.firstName} || ' ' || ${guests.lastName1} || ' ' || coalesce(${guests.lastName2}, '')) ilike unaccent(${pattern})`,
                ilike(guests.email, pattern),
                document ? ilike(guests.documentNumber, `${document}%`) : undefined,
              )
            : undefined,
        ),
      )
      .orderBy(sql`${stays.lastCheckIn} desc nulls last`, asc(guests.lastName1), asc(guests.id))
      .limit(limit ?? Number.MAX_SAFE_INTEGER)
      .offset(offset);

    // La última estancia de cada uno, en una sola consulta (no una por huésped: N+1).
    const ids = rows.map((row) => row.guest.id);
    const last = ids.length
      ? await this.db
          .selectDistinctOn([reservationGuests.guestId], {
            guestId: reservationGuests.guestId,
            reservationId: reservations.id,
            code: reservations.code,
            checkIn: reservations.checkIn,
          })
          .from(reservationGuests)
          .innerJoin(reservations, eq(reservations.id, reservationGuests.reservationId))
          .where(inArray(reservationGuests.guestId, ids))
          .orderBy(reservationGuests.guestId, desc(reservations.checkIn))
      : [];
    const lastByGuest = new Map(last.map((row) => [row.guestId, row]));
    const total = rows[0]?.total ?? (offset > 0 ? await this.count(hotelId, q) : 0);
    const list = rows.map((row) => {
      const stay = lastByGuest.get(row.guest.id);
      return {
        ...row.guest,
        stays: row.stays ?? 0,
        lastStay: stay
          ? {
              reservationId: stay.reservationId,
              code: formatReservationCode(stay.code),
              checkIn: stay.checkIn,
            }
          : null,
      };
    });
    return { guests: list, total };
  }

  /** Más allá de la última página no vuelve ninguna fila: el total, aparte. */
  private async count(hotelId: string, q: string) {
    return (await this.list(hotelId, q, 1, 0)).total;
  }

  async forReservation(hotelId: string, reservationId: string): Promise<ReservationGuests> {
    const [reservation] = await this.db
      .select({ online: reservations.onlineCheckin })
      .from(reservations)
      .where(and(eq(reservations.id, reservationId), eq(reservations.hotelId, hotelId)));
    if (!reservation) throw reservationNotFound();
    const rows = await this.db
      .select({ guest: guests, position: reservationGuests.position })
      .from(reservationGuests)
      .innerJoin(guests, eq(guests.id, reservationGuests.guestId))
      .where(eq(reservationGuests.reservationId, reservationId))
      .orderBy(asc(reservationGuests.position));
    return {
      guests: rows.map((row) => ({ ...toGuest(row.guest), isHolder: row.position === 0 })),
      online: reservation.online,
    };
  }

  /**
   * Check-in: valida, guarda a los viajeros y cambia el estado. Todo en una transacción:
   * o pasa todo o nada.
   */
  async checkIn(
    hotelId: string,
    reservationId: string,
    input: CheckInInput,
  ): Promise<ReservationDetail> {
    return this.db.transaction(async (tx) => {
      const current = await lockReservation(tx, hotelId, reservationId);
      const hotel = await this.hotel(tx, hotelId);
      const today = todayIn(hotel.timezone);

      const problem = checkInProblem(current, today);
      if (problem) {
        const messages = {
          notConfirmed: "Solo se hace el check-in de una reserva confirmada",
          noRoom: "Asigna una habitación antes del check-in",
          tooEarly: "Aún no es el día de llegada",
          tooLate: "La estancia ya terminó",
        };
        throw new ConflictException(
          apiError(`checkIn.${problem.code}`, messages[problem.code], {
            ...problem,
            code: `checkIn.${problem.code}`,
          }),
        );
      }
      const problems = travellerProblems(input.guests, current, today);
      if (problems.length) {
        throw new UnprocessableEntityException(
          apiError("travellers", "Faltan datos de los viajeros", { problems }),
        );
      }

      // La ficha del titular que creó la importación (solo nombre y contacto) se completa con
      // los datos del check-in: así no queda una ficha a medias y otra entera de la misma persona.
      const [pending] = await tx
        .select({ id: guests.id })
        .from(reservationGuests)
        .innerJoin(guests, eq(guests.id, reservationGuests.guestId))
        .where(
          and(
            eq(reservationGuests.reservationId, reservationId),
            eq(reservationGuests.position, 0),
            or(isNull(guests.birthDate), isNull(guests.nationality), isNull(guests.documentType)),
          ),
        );
      const saved: GuestRow[] = [];
      for (const [index, guest] of input.guests.entries()) {
        saved.push(
          index === 0 && pending
            ? await this.completeGuest(tx, hotelId, pending.id, guest)
            : await this.upsertGuest(tx, hotelId, guest),
        );
      }

      // Si se repite el check-in (se corrigió un dato), la lista se rehace entera.
      await tx.delete(reservationGuests).where(eq(reservationGuests.reservationId, reservationId));
      await tx
        .insert(reservationGuests)
        .values(
          saved.map((guest, position) => ({ hotelId, reservationId, guestId: guest.id, position })),
        );
      await tx
        .update(reservations)
        // Ya comprobados y guardados en sus fichas: la copia del check-in online sobra.
        .set({ status: "checked_in", onlineCheckin: null, updatedAt: new Date() })
        .where(and(eq(reservations.id, reservationId), eq(reservations.hotelId, hotelId)));

      return this.reservations.get(hotelId, reservationId, tx);
    });
  }

  /**
   * Check-out. Si se va antes, la estancia se acorta: las noches que no duerme se liberan
   * (vuelven a estar a la venta) y no se cobran. La política de cancelación no aplica: no
   * es una cancelación, el huésped ya estuvo. Cobrarlas o no es decisión del hotel (fase 4).
   */
  async checkOut(hotelId: string, reservationId: string): Promise<ReservationDetail> {
    return this.db.transaction(async (tx) => {
      const current = await lockReservation(tx, hotelId, reservationId);
      if (current.status !== "checked_in") {
        throw new ConflictException(
          apiError("checkOut.notCheckedIn", "Solo se hace el check-out de quien está alojado"),
        );
      }
      const hotel = await this.hotel(tx, hotelId);
      const checkOut = checkOutDate(current, todayIn(hotel.timezone));
      let totalCents = current.totalCents;
      if (checkOut < current.checkOut) {
        await tx
          .delete(reservationNights)
          .where(
            and(
              eq(reservationNights.reservationId, reservationId),
              gte(reservationNights.date, checkOut),
            ),
          );
        const kept = await tx
          .select({ amountCents: reservationNights.amountCents })
          .from(reservationNights)
          .where(eq(reservationNights.reservationId, reservationId));
        totalCents = kept.reduce((sum, night) => sum + night.amountCents, 0);
      }
      await tx
        .update(reservations)
        .set({ status: "checked_out", checkOut, totalCents, updatedAt: new Date() })
        .where(and(eq(reservations.id, reservationId), eq(reservations.hotelId, hotelId)));
      return this.reservations.get(hotelId, reservationId, tx);
    });
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  /**
   * Quien vuelve no se duplica: con documento, se actualiza su ficha (pudo cambiar de
   * dirección). Sin documento (un menor), se crea una ficha nueva.
   */
  private async upsertGuest(tx: Transaction, hotelId: string, input: GuestInput) {
    const values = { ...input, hotelId, updatedAt: new Date() };
    const query = tx.insert(guests).values(values);
    const [row] = input.documentType
      ? await query
          .onConflictDoUpdate({
            target: [guests.hotelId, guests.documentType, guests.documentNumber],
            set: values,
          })
          .returning()
      : await query.returning();
    if (!row) throw new Error("INSERT sin fila devuelta");
    return row;
  }

  /**
   * Completa una ficha a medias con los datos del check-in. Si ese documento ya es de otra
   * ficha (la persona ya se alojó antes), manda esa: es la misma persona.
   */
  private async completeGuest(tx: Transaction, hotelId: string, id: string, input: GuestInput) {
    if (input.documentType && input.documentNumber) {
      const [known] = await tx
        .select({ id: guests.id })
        .from(guests)
        .where(
          and(
            eq(guests.hotelId, hotelId),
            eq(guests.documentType, input.documentType),
            eq(guests.documentNumber, input.documentNumber),
          ),
        );
      if (known && known.id !== id) return this.upsertGuest(tx, hotelId, input);
    }
    const [row] = await tx
      .update(guests)
      .set({ ...input, updatedAt: new Date() })
      .where(and(eq(guests.id, id), eq(guests.hotelId, hotelId)))
      .returning();
    if (!row) throw new Error("UPDATE sin fila devuelta");
    return row;
  }

  private async hotel(tx: Transaction, hotelId: string) {
    const [hotel] = await tx
      .select({ timezone: hotels.timezone })
      .from(hotels)
      .where(eq(hotels.id, hotelId));
    if (!hotel) throw new Error("Hotel no encontrado");
    return hotel;
  }
}
