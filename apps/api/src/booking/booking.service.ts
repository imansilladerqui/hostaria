import { randomBytes } from "node:crypto";
import {
  AI_COMMISSION,
  addDays,
  type BookingSettings,
  type BookingStatus,
  type CreateBookingInput,
  type CreatedBooking,
  formatReservationCode,
  MAX_STAY_NIGHTS,
  type Offer,
  type PublicHotel,
  quoteStay,
  type StaySearch,
  stayNights,
  todayIn,
  type UpdateBookingSettingsInput,
} from "@hostaria/shared";
import {
  BadGatewayException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { and, asc, eq, gte, isNotNull, isNull, lt, ne } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { WindowCounter } from "../common/windowCounter.js";
import { ENV } from "../config/config.module.js";
import type { Env } from "../config/env.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { type Transaction, withHotel } from "../db/hotelScope.js";
import {
  cancellationPolicies,
  dailyRates,
  hotels,
  ratePlans,
  reservations,
  roomTypes,
} from "../db/schema.js";
import { MAIL_CLIENT, type MailClient } from "../mail/mailClient.js";
import { freeRooms } from "../reservations/availability.js";
import { ReservationsService } from "../reservations/reservations.service.js";
import { PAYMENT_CLIENT, type PaymentClient } from "./paymentClient.js";

/** Lo que se guarda una habitación sin pagar. El cobro de Stripe caduca a la vez (mínimo 30). */
export const HOLD_MINUTES = 31;
/** Reservas por IP y hora: cada una ocupa una habitación media hora. */
export const BOOKINGS_PER_IP_PER_HOUR = 5;
const SEARCHES_PER_IP_PER_HOUR = 120;
const BOOKING_HORIZON_DAYS = 365;

type HotelRow = typeof hotels.$inferSelect;
export type BookingChannel = "web" | "ai";

const tooMany = () =>
  new HttpException(
    apiError("tooManyAttempts", "Demasiadas peticiones. Vuelve a probar dentro de una hora."),
    HttpStatus.TOO_MANY_REQUESTS,
  );
const hotelNotFound = () =>
  new NotFoundException(apiError("bookingNotFound", "Este hotel no tiene reservas online"));
const paymentsDown = () =>
  new BadGatewayException(
    apiError("paymentUnavailable", "No se puede cobrar ahora mismo. Vuelve a probar más tarde."),
  );

/** Un hotel vende online si lo ha activado, puede cobrar y no está de baja. */
const sells = (hotel: HotelRow) =>
  hotel.bookingEnabled && hotel.stripeReady && !!hotel.stripeAccountId && !hotel.suspendedAt;

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);
  private readonly bookingsPerIp = new WindowCounter(60 * 60 * 1000);
  private readonly searchesPerIp = new WindowCounter(60 * 60 * 1000);

  constructor(
    @Inject(DB_ROOT) private readonly root: Database,
    @Inject(PAYMENT_CLIENT) private readonly payments: PaymentClient,
    @Inject(MAIL_CLIENT) private readonly mail: MailClient,
    @Inject(ENV) private readonly env: Env,
    private readonly reservations: ReservationsService,
  ) {}

  // ─── Ajustes del hotel ────────────────────────────────────────────────────

  async settings(hotelId: string): Promise<BookingSettings> {
    const hotel = await this.hotel(hotelId);
    let ready = hotel.stripeReady;
    if (!ready && hotel.stripeAccountId) {
      // El hotel vuelve de Stripe: se le pregunta si ya puede cobrar.
      ready = await this.payments.canCharge(hotel.stripeAccountId).catch(() => false);
      if (ready) {
        await this.root.update(hotels).set({ stripeReady: true }).where(eq(hotels.id, hotelId));
      }
    }
    return {
      enabled: hotel.bookingEnabled,
      slug: hotel.bookingSlug,
      city: hotel.city,
      payments: !hotel.stripeAccountId ? "missing" : ready ? "ready" : "pending",
      url: hotel.bookingSlug ? `${this.env.WEB_ORIGIN}/reservar/${hotel.bookingSlug}` : null,
    };
  }

  async updateSettings(hotelId: string, input: UpdateBookingSettingsInput) {
    const [taken] = await this.root
      .select({ id: hotels.id })
      .from(hotels)
      .where(and(eq(hotels.bookingSlug, input.slug), ne(hotels.id, hotelId)));
    if (taken) {
      throw new ConflictException(apiError("slugTaken", "Esa dirección ya la usa otro hotel"));
    }
    await this.root
      .update(hotels)
      .set({ bookingEnabled: input.enabled, bookingSlug: input.slug, city: input.city })
      .where(eq(hotels.id, hotelId));
    return this.settings(hotelId);
  }

  /** El alta de cobros: se crea la cuenta (una vez) y se manda al hotel a completarla. */
  async connectPayments(hotelId: string, email: string) {
    const hotel = await this.hotel(hotelId);
    try {
      let accountId = hotel.stripeAccountId;
      if (!accountId) {
        accountId = await this.payments.createAccount({ name: hotel.name, email });
        await this.root
          .update(hotels)
          .set({ stripeAccountId: accountId })
          .where(eq(hotels.id, hotelId));
      }
      return {
        url: await this.payments.onboardingUrl(accountId, `${this.env.WEB_ORIGIN}/ajustes`),
      };
    } catch (error) {
      this.logger.warn(`Alta de cobros de ${hotelId}: ${String(error)}`);
      throw paymentsDown();
    }
  }

  // ─── Público: la web del hotel y la IA ────────────────────────────────────

  async publicHotel(slug: string): Promise<PublicHotel> {
    const hotel = await this.bySlug(slug);
    return {
      name: hotel.name,
      city: hotel.city,
      currency: hotel.currency,
      today: todayIn(hotel.timezone),
    };
  }

  /** Los hoteles que venden online en una ciudad (para el asistente de un huésped). */
  async hotelsIn(city: string) {
    const rows = await this.root
      .select()
      .from(hotels)
      .where(and(eq(hotels.bookingEnabled, true), eq(hotels.stripeReady, true)))
      .orderBy(asc(hotels.name));
    const wanted = fold(city);
    return rows
      .filter((hotel) => sells(hotel) && hotel.bookingSlug && fold(hotel.city).includes(wanted))
      .slice(0, 20)
      .map((hotel) => ({ hotel: hotel.bookingSlug ?? "", name: hotel.name, city: hotel.city }));
  }

  /** `ip` para el freno de la web; la IA trae el suyo (todos sus huéspedes comparten IP). */
  async search(slug: string, stay: StaySearch, ip?: string): Promise<Offer[]> {
    if (ip && this.searchesPerIp.increment(ip) > SEARCHES_PER_IP_PER_HOUR) throw tooMany();
    const hotel = await this.bySlug(slug);
    this.assertDates(hotel, stay);
    return withHotel(this.root, hotel.id, (tx) => this.offers(tx, hotel.id, stay));
  }

  /** Guarda la habitación media hora y devuelve el enlace de pago. */
  async book(
    slug: string,
    input: CreateBookingInput,
    /** A quién se le cuentan las reservas: la IP en la web, el correo del huésped en la IA. */
    limitKey: string,
    channel: BookingChannel,
  ): Promise<CreatedBooking> {
    if (this.bookingsPerIp.increment(limitKey) > BOOKINGS_PER_IP_PER_HOUR) throw tooMany();
    const hotel = await this.bySlug(slug);
    this.assertDates(hotel, input);
    const expiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000);
    const token = randomBytes(32).toString("base64url");
    const { roomTypeId, ratePlanId, checkIn, checkOut, adults, children } = input;

    const created = await withHotel(this.root, hotel.id, async (tx) => {
      const detail = await this.reservations.create(hotel.id, {
        roomTypeId,
        ratePlanId,
        checkIn,
        checkOut,
        adults,
        children,
        guestName: input.guestName,
        guestEmail: input.guestEmail,
        guestPhone: input.guestPhone,
        source: channel,
        notes: "",
        roomId: null,
        externalRef: null,
      });
      await tx
        .update(reservations)
        .set({
          onlineCheckinToken: token,
          // Un margen sobre la caducidad del cobro: primero muere el pago, luego la reserva.
          paymentDueAt: new Date(expiresAt.getTime() + 2 * 60_000),
        })
        .where(eq(reservations.id, detail.id));
      return detail;
    });

    const page = `${this.env.WEB_ORIGIN}/reservar/${slug}`;
    try {
      const checkout = await this.payments.createCheckout({
        accountId: hotel.stripeAccountId ?? "",
        reference: created.id,
        amountCents: created.totalCents,
        feeCents: channel === "ai" ? Math.round(created.totalCents * AI_COMMISSION) : 0,
        currency: hotel.currency,
        description: `${hotel.name} · ${checkIn} → ${checkOut} · ${created.code}`,
        email: input.guestEmail,
        successUrl: `${page}#pago.${token}`,
        cancelUrl: page,
        expiresAt,
      });
      await withHotel(this.root, hotel.id, (tx) =>
        tx
          .update(reservations)
          .set({ paymentSessionId: checkout.id })
          .where(eq(reservations.id, created.id)),
      );
      return {
        paymentUrl: checkout.url,
        totalCents: created.totalCents,
        expiresAt: expiresAt.toISOString(),
      };
    } catch (error) {
      this.logger.warn(`Cobro de la reserva ${created.id}: ${String(error)}`);
      await withHotel(this.root, hotel.id, () =>
        this.reservations.releaseUnpaid(hotel.id, created.id),
      );
      throw paymentsDown();
    }
  }

  /** Cómo va el pago de una reserva, con el secreto que solo tiene quien reservó. */
  async status(token: string): Promise<BookingStatus> {
    const [owner] = await this.root
      .select({ hotelId: reservations.hotelId, id: reservations.id })
      .from(reservations)
      .where(eq(reservations.onlineCheckinToken, token));
    if (!owner) throw hotelNotFound();
    await this.settle(owner.hotelId, owner.id);
    const hotel = await this.hotel(owner.hotelId);
    const [row] = await this.root.select().from(reservations).where(eq(reservations.id, owner.id));
    if (!row) throw hotelNotFound();
    return {
      status: row.status === "cancelled" ? "expired" : row.paidAt ? "paid" : "pending",
      code: formatReservationCode(row.code),
      hotelName: hotel.name,
      checkIn: row.checkIn,
      checkOut: row.checkOut,
      totalCents: row.totalCents,
      currency: hotel.currency,
    };
  }

  /**
   * Pregunta a Stripe por un cobro pendiente y actúa: pagado, se apunta y se avisa; caducado,
   * se libera la habitación. Lo que dice el navegador no cuenta: solo lo que dice Stripe.
   */
  async settle(hotelId: string, reservationId: string) {
    const [row] = await this.root
      .select()
      .from(reservations)
      .where(and(eq(reservations.id, reservationId), eq(reservations.hotelId, hotelId)));
    if (!row?.paymentDueAt || row.paidAt) return;
    const hotel = await this.hotel(hotelId);
    const overdue = row.paymentDueAt < new Date();
    let state: "open" | "paid" | "expired" = "expired";
    if (row.paymentSessionId) {
      try {
        state = await this.payments.checkoutState(
          row.paymentSessionId,
          row.source === "ai" ? null : hotel.stripeAccountId,
        );
      } catch (error) {
        // Sin respuesta no se libera nada: podría estar pagado.
        this.logger.warn(`Sin estado del cobro ${reservationId}: ${String(error)}`);
        return;
      }
    } else if (!overdue) {
      return;
    }
    if (state === "paid") {
      const marked = await withHotel(this.root, hotelId, (tx) =>
        tx
          .update(reservations)
          // Su confirmación ya lleva el enlace de check-in: cuenta como la invitación.
          .set({
            paidAt: new Date(),
            checkinInvitedAt: new Date(),
            paymentDueAt: null,
            updatedAt: new Date(),
          })
          .where(and(eq(reservations.id, reservationId), isNull(reservations.paidAt)))
          .returning({ id: reservations.id }),
      );
      if (marked.length) await this.confirmByMail(hotel, row);
    } else if (state === "expired" || overdue) {
      await withHotel(this.root, hotelId, () =>
        this.reservations.releaseUnpaid(hotelId, reservationId),
      );
    }
  }

  /** Lo que corre cada pocos minutos: cobros a medias de quien no volvió a la web. */
  async sweep() {
    const rows = await this.root
      .select({ hotelId: reservations.hotelId, id: reservations.id })
      .from(reservations)
      .where(
        and(
          isNotNull(reservations.paymentDueAt),
          isNull(reservations.paidAt),
          ne(reservations.status, "cancelled"),
          lt(reservations.paymentDueAt, new Date()),
        ),
      );
    for (const { hotelId, id } of rows) {
      await this.settle(hotelId, id).catch((error: unknown) =>
        this.logger.warn(`Cobro ${id}: ${String(error)}`),
      );
    }
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  private async hotel(hotelId: string) {
    const [hotel] = await this.root.select().from(hotels).where(eq(hotels.id, hotelId));
    if (!hotel) throw hotelNotFound();
    return hotel;
  }

  private async bySlug(slug: string) {
    const [hotel] = await this.root.select().from(hotels).where(eq(hotels.bookingSlug, slug));
    if (!hotel || !sells(hotel)) throw hotelNotFound();
    return hotel;
  }

  private assertDates(hotel: HotelRow, { checkIn, checkOut }: StaySearch) {
    const today = todayIn(hotel.timezone);
    const valid =
      checkIn >= today &&
      checkIn <= addDays(today, BOOKING_HORIZON_DAYS) &&
      checkOut > checkIn &&
      checkOut <= addDays(checkIn, MAX_STAY_NIGHTS);
    if (!valid) {
      throw new UnprocessableEntityException(
        apiError("bookingDates", "Revisa las fechas de llegada y salida"),
      );
    }
  }

  /** Cada tipo con sitio para esas personas, en cada plan con precio para todas las noches. */
  private async offers(tx: Transaction, hotelId: string, stay: StaySearch): Promise<Offer[]> {
    const types = await tx
      .select()
      .from(roomTypes)
      .where(
        and(
          eq(roomTypes.hotelId, hotelId),
          eq(roomTypes.active, true),
          gte(roomTypes.maxOccupancy, stay.adults + stay.children),
        ),
      )
      .orderBy(asc(roomTypes.sortOrder));
    const plans = await tx
      .select({
        id: ratePlans.id,
        name: ratePlans.name,
        freeCancellationDays: cancellationPolicies.freeCancellationDays,
        penalty: cancellationPolicies.penalty,
      })
      .from(ratePlans)
      .innerJoin(cancellationPolicies, eq(cancellationPolicies.id, ratePlans.cancellationPolicyId))
      .where(and(eq(ratePlans.hotelId, hotelId), eq(ratePlans.active, true)));
    const nights = stayNights(stay.checkIn, stay.checkOut);
    const offers: Offer[] = [];
    for (const type of types) {
      const free = await freeRooms(tx, { ...stay, roomTypeId: type.id });
      if (free === 0) continue;
      const rates = await tx
        .select()
        .from(dailyRates)
        .where(
          and(
            eq(dailyRates.roomTypeId, type.id),
            gte(dailyRates.date, stay.checkIn),
            lt(dailyRates.date, stay.checkOut),
          ),
        );
      for (const plan of plans) {
        const quote = quoteStay(
          nights,
          new Map(rates.filter((r) => r.ratePlanId === plan.id).map((r) => [r.date, r])),
        );
        if (!quote.ok) continue;
        offers.push({
          roomTypeId: type.id,
          roomType: type.name,
          description: type.description,
          ratePlanId: plan.id,
          ratePlan: plan.name,
          totalCents: quote.totalCents,
          freeCancellationDays: plan.freeCancellationDays,
          penalty: plan.penalty,
        });
      }
    }
    return offers.sort((a, b) => a.totalCents - b.totalCents);
  }

  /** La confirmación, con su enlace de check-in. Si el correo falla, la reserva vale igual. */
  private async confirmByMail(hotel: HotelRow, row: typeof reservations.$inferSelect) {
    if (!row.guestEmail) return;
    const code = formatReservationCode(row.code);
    const link = `${this.env.WEB_ORIGIN}/checkin#${row.onlineCheckinToken}`;
    const lines = [
      `Reserva ${code} confirmada y pagada en ${hotel.name}: del ${row.checkIn} al ${row.checkOut}.`,
      `Booking ${code} is confirmed and paid: ${row.checkIn} to ${row.checkOut}.`,
      `Check-in online: ${link}`,
    ];
    await this.mail
      .send({
        to: row.guestEmail,
        fromName: hotel.name,
        subject: `${hotel.name} · ${code}`,
        text: lines.join("\n\n"),
        html: lines.map((line) => `<p>${escapeHtml(line)}</p>`).join(""),
      })
      .catch((error: unknown) =>
        this.logger.warn(`Sin correo de confirmación ${row.id}: ${String(error)}`),
      );
  }
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
