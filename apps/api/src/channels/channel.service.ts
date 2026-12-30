import {
  type ChannelBooking,
  type ChannelEvent,
  type ChannelOutcome,
  type ChannelReconciliation,
  type ChannelStatus,
  createReservationSchema,
  formatReservationCode,
} from "@hostaria/shared";
import { BadGatewayException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { and, desc, eq, isNotNull, isNull, like, ne, sql } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { reasonOf } from "../common/databaseError.filter.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { type Transaction, withHotel } from "../db/hotelScope.js";
import {
  channelEvents,
  channelReconciliations,
  channelUpdates,
  hotels,
  reservations,
  roomTypes,
} from "../db/schema.js";
import { ReservationsService } from "../reservations/reservations.service.js";
import { toBookings } from "./channelBookings.js";
import { CHANNEL_CLIENT, type ChannelClient } from "./channelClient.js";
import { CHANNEL_HORIZON_DAYS, ChannelOutbox } from "./channelOutbox.js";

/** Cuántos días hacia atrás mira la reconciliación (por salida): cubre avisos de un mes. */
const _RECONCILE_LOOKBACK_DAYS = 30;
const EVENTS_SHOWN = 20;

type Applied = { outcome: ChannelOutcome | "duplicate"; overbooked: boolean };

/**
 * Las reservas que llegan de los portales y la reconciliación diaria. Cada
 * revisión se aplica como ESTADO: si no está, se crea; si está, se pone como dice el portal;
 * si viene cancelada, se cancela. Repetida o más vieja que la ya aplicada, no hace nada.
 */
@Injectable()
export class ChannelService {
  private readonly logger = new Logger(ChannelService.name);

  constructor(
    @Inject(DB_ROOT) private readonly root: Database,
    @Inject(CHANNEL_CLIENT) private readonly client: ChannelClient,
    private readonly reservations: ReservationsService,
    private readonly outbox: ChannelOutbox,
  ) {}

  /**
   * Conecta un hotel con los portales: crea su propiedad en Channex (una vez) y apunta el
   * año entero de cada tipo. Lo pide el equipo de hostar.ia desde la consola.
   */
  async connect(hotelId: string) {
    const [hotel] = await this.root.select().from(hotels).where(eq(hotels.id, hotelId));
    if (!hotel) throw new NotFoundException(apiError("hotelNotFound", "Hotel no encontrado"));
    const propertyId =
      hotel.channexPropertyId ??
      (await this.client
        .createProperty({ title: hotel.name, currency: "EUR", timezone: hotel.timezone })
        .catch((error: unknown) => {
          this.logger.warn(`Alta en Channex de ${hotelId}: ${String(error)}`);
          throw new BadGatewayException(
            apiError("channelUnavailable", "Channex no ha aceptado la conexión. Revisa la clave."),
          );
        }));
    await this.linkProperty(hotelId, propertyId);
    return { propertyId, name: hotel.name };
  }

  /** La base impide que dos hoteles compartan propiedad. */
  async linkProperty(hotelId: string, propertyId: string) {
    await withHotel(this.root, hotelId, async (tx) => {
      await tx.update(hotels).set({ channexPropertyId: propertyId }).where(eq(hotels.id, hotelId));
      await this.markAll(tx, hotelId);
    });
  }

  private async markAll(tx: Transaction, hotelId: string) {
    const types = await tx
      .select({ id: roomTypes.id })
      .from(roomTypes)
      .where(and(eq(roomTypes.hotelId, hotelId), eq(roomTypes.active, true)));
    for (const type of types) await this.outbox.markHorizon(tx, hotelId, type.id);
    return types.length;
  }

  /**
   * Recoge las reservas que Channex aún no nos ha visto confirmar, las aplica y las confirma.
   * Cada habitación de una reserva múltiple es una reserva nuestra.
   */
  async pull(hotelId: string) {
    const [hotel] = await this.root.select().from(hotels).where(eq(hotels.id, hotelId));
    if (!hotel?.channexPropertyId) return { fetched: 0, applied: 0 };
    const types = new Map(
      Object.entries(hotel.channelRooms).map(([ours, entry]) => [entry.id, { ours, ...entry }]),
    );
    const revisions = await this.client.pendingRevisions(hotel.channexPropertyId);
    let applied = 0;
    for (const revision of revisions) {
      const bookings = toBookings(revision, hotel.channexPropertyId, types);
      if (!bookings) {
        // Sin confirmar: Channex la repite y avisa por correo, hasta que se revise.
        this.logger.warn(`Reserva ${revision.otaReservationId} con habitación sin relacionar`);
        continue;
      }
      bookings.push(...(await this.droppedRooms(hotelId, revision.otaReservationId, bookings)));
      let failed = false;
      for (const booking of bookings) {
        const { outcome } = await this.apply(hotelId, booking, "reconcile");
        if (outcome === "failed") failed = true;
        else if (outcome !== "duplicate" && outcome !== "stale") applied += 1;
      }
      // Sin confirmar lo que no entró: se reintenta, y Channex avisa por correo si sigue así.
      if (!failed) await this.client.acknowledge(revision.id);
    }
    return { fetched: revisions.length, applied };
  }

  /** Una reserva que pierde habitaciones: las que ya no vienen se cancelan. */
  private async droppedRooms(hotelId: string, reference: string, current: ChannelBooking[]) {
    const [first] = current;
    if (!first) return [];
    const rows = await withHotel(this.root, hotelId, (tx) =>
      tx
        .select({ externalRef: reservations.externalRef })
        .from(reservations)
        .where(
          and(
            eq(reservations.hotelId, hotelId),
            eq(reservations.source, first.ota),
            like(reservations.externalRef, `${reference}#%`),
            ne(reservations.status, "cancelled"),
          ),
        ),
    );
    const kept = new Set(current.map((booking) => booking.otaReservationId));
    return rows
      .flatMap((row) => (row.externalRef && !kept.has(row.externalRef) ? [row.externalRef] : []))
      .map((otaReservationId) => ({
        ...first,
        otaReservationId,
        revisionId: `${first.revisionId}:${otaReservationId.split("#")[1]}`,
        status: "cancelled" as const,
      }));
  }

  async apply(
    hotelId: string,
    booking: ChannelBooking,
    via: "webhook" | "reconcile",
  ): Promise<Applied> {
    return withHotel(this.root, hotelId, async (tx) => {
      // Dos avisos de la MISMA reserva a la vez esperan su turno; de reservas distintas, no.
      // Es un candado por clave, sin fila que bloquear: la reserva puede no existir aún.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`${hotelId}:${booking.ota}:${booking.otaReservationId}`}, 0))`,
      );
      const [seen] = await tx
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(eq(channelEvents.id, booking.revisionId));
      if (seen) return { outcome: "duplicate", overbooked: false };

      const [current] = await tx
        .select()
        .from(reservations)
        .where(
          and(
            eq(reservations.hotelId, hotelId),
            eq(reservations.source, booking.ota),
            eq(reservations.externalRef, booking.otaReservationId),
          ),
        );

      // La revisión más alta ya vista de esta reserva, aunque nunca llegara a existir aquí:
      // si la cancelación llega antes que el alta, el alta viejo no la resucita.
      const [seenRevision] = await tx
        .select({ max: sql<number | null>`max(${channelEvents.revision})` })
        .from(channelEvents)
        .where(
          and(
            eq(channelEvents.ota, booking.ota),
            eq(channelEvents.otaReservationId, booking.otaReservationId),
            sql`${channelEvents.outcome} <> 'failed'`,
          ),
        );
      const known = Math.max(current?.externalRevision ?? 0, seenRevision?.max ?? 0);

      let result: { outcome: ChannelOutcome; overbooked: boolean; detail: string | null };
      let reservationId = current?.id ?? null;
      try {
        if (known >= booking.revision) {
          result = {
            outcome: "stale",
            overbooked: false,
            detail: `Ya estaba aplicada la revisión ${known}`,
          };
        } else if (booking.status === "cancelled") {
          result = await this.cancel(tx, hotelId, current, booking);
        } else if (!current) {
          const created = await this.reservations.create(hotelId, this.toInput(booking), {
            totalCents: booking.totalCents,
            revision: booking.revision,
          });
          reservationId = created.id;
          result = {
            outcome: "created",
            overbooked: created.overbooked.length > 0,
            detail: overbookedDetail(created.overbooked),
          };
        } else if (current.status === "cancelled" || current.status === "checked_out") {
          result = {
            outcome: "failed",
            overbooked: false,
            detail: "La reserva ya está cerrada aquí: revísala con el portal",
          };
        } else {
          const moved = await this.reservations.move(
            hotelId,
            current.id,
            {
              checkIn: booking.checkIn,
              checkOut: booking.checkOut,
              roomTypeId: booking.roomTypeId,
            },
            { totalCents: booking.totalCents, revision: booking.revision },
          );
          await this.reservations.update(hotelId, current.id, {
            guestName: booking.guestName,
            guestEmail: booking.guestEmail,
            adults: booking.adults,
            children: booking.children,
          });
          result = {
            outcome: "updated",
            overbooked: moved.overbooked.length > 0,
            detail: overbookedDetail(moved.overbooked),
          };
        }
      } catch (error) {
        // El error deshizo solo su SAVEPOINT: el aviso queda apuntado como fallido, a la vista.
        this.logger.warn(`Reserva de ${booking.ota} sin aplicar: ${(error as Error).message}`);
        result = { outcome: "failed", overbooked: false, detail: reasonOf(error) };
      }

      const event = {
        // Lo que falla se apunta con otro id: así se vuelve a intentar (el registro no se edita).
        id: result.outcome === "failed" ? `${booking.revisionId}!fallo` : booking.revisionId,
        hotelId,
        ota: booking.ota,
        otaReservationId: booking.otaReservationId,
        revision: booking.revision,
        outcome: result.outcome,
        overbooked: result.overbooked,
        via,
        detail: result.detail,
        reservationId,
        guestName: booking.guestName,
      };
      await tx.insert(channelEvents).values(event).onConflictDoNothing();
      return { outcome: result.outcome, overbooked: result.overbooked };
    });
  }

  /**
   * La reconciliación: lo que Channex tiene se aplica con la misma lógica (lo ya aplicado no
   * cambia nada) y se reenvía el estado del año entero. Cubre avisos perdidos en los dos
   * sentidos.
   */
  async reconcile(hotelId: string): Promise<ChannelReconciliation> {
    const { fetched, applied } = await this.pull(hotelId);
    return withHotel(this.root, hotelId, async (tx) => {
      const types = await this.markAll(tx, hotelId);
      const [row] = await tx
        .insert(channelReconciliations)
        .values({ hotelId, fetched, applied, pushedDays: types * CHANNEL_HORIZON_DAYS })
        .returning();
      if (!row) throw new Error("INSERT sin fila devuelta");
      return toReconciliation(row);
    });
  }

  /** Los hoteles conectados. Los de baja no: no se traen reservas nuevas ni se toca nada. */
  private connected() {
    return this.root
      .select({ hotelId: hotels.id })
      .from(hotels)
      .where(and(isNotNull(hotels.channexPropertyId), isNull(hotels.suspendedAt)));
  }

  private async forEachConnected(task: (hotelId: string) => Promise<unknown>) {
    for (const { hotelId } of await this.connected()) {
      await task(hotelId).catch((error: unknown) =>
        this.logger.warn(`Portales del hotel ${hotelId}: ${String(error)}`),
      );
    }
  }

  /** Cada pocos minutos: las reservas nuevas. */
  pullAll() {
    return this.forEachConnected((hotelId) => this.pull(hotelId));
  }

  /** Cada noche: además, se vuelve a enviar el año entero. */
  reconcileAll() {
    return this.forEachConnected((hotelId) => this.reconcile(hotelId));
  }

  async status(hotelId: string): Promise<ChannelStatus> {
    return withHotel(this.root, hotelId, async (tx) => {
      const [hotel] = await tx
        .select({ propertyId: hotels.channexPropertyId })
        .from(hotels)
        .where(eq(hotels.id, hotelId));
      const [counts] = await tx
        .select({
          pending: sql<number>`count(*) filter (where ${channelUpdates.status} = 'pending')::int`,
          failed: sql<number>`count(*) filter (where ${channelUpdates.status} = 'failed')::int`,
          lastSentAt: sql<Date | null>`max(${channelUpdates.sentAt})`,
        })
        .from(channelUpdates);
      const [lastError] = await tx
        .select({ message: channelUpdates.lastError })
        .from(channelUpdates)
        .where(sql`${channelUpdates.status} <> 'sent' and ${channelUpdates.lastError} is not null`)
        .orderBy(desc(channelUpdates.createdAt))
        .limit(1);
      const events = await tx
        .select({ event: channelEvents, code: reservations.code })
        .from(channelEvents)
        .leftJoin(reservations, eq(reservations.id, channelEvents.reservationId))
        .orderBy(desc(channelEvents.receivedAt))
        .limit(EVENTS_SHOWN);
      const [reconciliation] = await tx
        .select()
        .from(channelReconciliations)
        .orderBy(desc(channelReconciliations.createdAt))
        .limit(1);
      return {
        connected: Boolean(hotel?.propertyId),
        propertyId: hotel?.propertyId ?? null,
        updates: {
          pending: counts?.pending ?? 0,
          failed: counts?.failed ?? 0,
          lastSentAt: counts?.lastSentAt ? new Date(counts.lastSentAt).toISOString() : null,
          lastError: lastError?.message ?? null,
        },
        events: events.map(({ event, code }) => toEvent(event, code)),
        lastReconciliation: reconciliation ? toReconciliation(reconciliation) : null,
      };
    });
  }

  /** Lo fallido vuelve a la cola: se enviará el estado de ese momento. */
  async retryFailed(hotelId: string) {
    const retried = await withHotel(this.root, hotelId, (tx) =>
      tx
        .update(channelUpdates)
        .set({ status: "pending", attempts: 0, lastError: null })
        .where(eq(channelUpdates.status, "failed"))
        .returning({ updateId: channelUpdates.id, hotelId: channelUpdates.hotelId }),
    );
    await Promise.all(retried.map((job) => this.outbox.enqueue(job)));
    return this.status(hotelId);
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  private toInput(booking: ChannelBooking) {
    return createReservationSchema.parse({
      roomTypeId: booking.roomTypeId,
      ratePlanId: booking.ratePlanId,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      adults: booking.adults,
      children: booking.children,
      guestName: booking.guestName,
      guestEmail: booking.guestEmail,
      source: booking.ota,
      externalRef: booking.otaReservationId,
    });
  }

  private async cancel(
    tx: Transaction,
    hotelId: string,
    current: typeof reservations.$inferSelect | undefined,
    booking: ChannelBooking,
  ): Promise<{ outcome: ChannelOutcome; overbooked: boolean; detail: string | null }> {
    if (!current) {
      return { outcome: "cancelled", overbooked: false, detail: "No llegó a estar en hostar.ia" };
    }
    if (current.status === "confirmed") {
      await this.reservations.cancel(hotelId, current.id);
    } else if (current.status !== "cancelled") {
      return {
        outcome: "failed",
        overbooked: false,
        detail: "El huésped ya llegó: el portal la cancela, pero aquí sigue abierta",
      };
    }
    await tx
      .update(reservations)
      .set({ externalRevision: booking.revision })
      .where(and(eq(reservations.id, current.id), eq(reservations.hotelId, hotelId)));
    return { outcome: "cancelled", overbooked: false, detail: null };
  }
}

const overbookedDetail = (nights: string[]) =>
  nights.length
    ? `Overbooking: lleno ${nights.length === 1 ? "la noche" : "las noches"} ${nights.join(", ")}`
    : null;

const toEvent = (event: typeof channelEvents.$inferSelect, code: number | null): ChannelEvent => ({
  id: event.id,
  ota: event.ota,
  otaReservationId: event.otaReservationId,
  outcome: event.outcome,
  overbooked: event.overbooked,
  via: event.via,
  detail: event.detail,
  reservationId: event.reservationId,
  reservationCode: code === null ? null : formatReservationCode(code),
  guestName: event.guestName,
  receivedAt: event.receivedAt.toISOString(),
});

const toReconciliation = (
  row: typeof channelReconciliations.$inferSelect,
): ChannelReconciliation => ({
  at: row.createdAt.toISOString(),
  fetched: row.fetched,
  applied: row.applied,
  pushedDays: row.pushedDays,
});
