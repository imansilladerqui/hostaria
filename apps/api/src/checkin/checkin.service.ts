import { randomBytes } from "node:crypto";
import {
  type OnlineCheckinInput,
  type PublicCheckin,
  todayIn,
  travellerProblems,
} from "@hostaria/shared";
import {
  ConflictException,
  GoneException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { WindowCounter } from "../common/windowCounter.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { type Transaction, withHotel } from "../db/hotelScope.js";
import { hotels, reservations } from "../db/schema.js";
import { lockReservation } from "../reservations/lockReservation.js";

/** Aperturas y envíos por IP y hora: sobra para un grupo y frena a quien pruebe enlaces. */
export const CHECKIN_REQUESTS_PER_IP_PER_HOUR = 60;

const notFound = () =>
  new NotFoundException(apiError("checkinNotFound", "Este enlace de check-in no es válido"));
const closed = () =>
  new GoneException(apiError("checkinClosed", "Este check-in online ya está cerrado"));

@Injectable()
export class CheckinService {
  private readonly perIp = new WindowCounter(60 * 60 * 1000);

  constructor(@Inject(DB_ROOT) private readonly root: Database) {}

  /** El enlace de una reserva. Siempre el mismo: pedirlo otra vez no invalida el enviado. */
  link(hotelId: string, reservationId: string) {
    return withHotel(this.root, hotelId, async (tx) => {
      const current = await lockReservation(tx, hotelId, reservationId);
      if (current.status !== "confirmed") {
        throw new ConflictException(
          apiError("checkinClosed", "Solo una reserva confirmada admite check-in online"),
        );
      }
      if (current.onlineCheckinToken) return { token: current.onlineCheckinToken };
      const token = randomBytes(32).toString("base64url");
      await tx
        .update(reservations)
        .set({ onlineCheckinToken: token })
        .where(eq(reservations.id, reservationId));
      return { token };
    });
  }

  async open(token: string, ip: string): Promise<PublicCheckin> {
    return this.withReservation(token, ip, async (_tx, { reservation, hotelName, today }) => ({
      hotelName,
      checkIn: reservation.checkIn,
      checkOut: reservation.checkOut,
      adults: reservation.adults,
      children: reservation.children,
      submitted: reservation.onlineCheckinAt !== null,
      today,
    }));
  }

  /** Guarda lo que envía el huésped. No toca las fichas: eso lo hace recepción al comprobar. */
  async submit({ token, guests }: OnlineCheckinInput, ip: string) {
    await this.withReservation(token, ip, async (tx, { reservation, today }) => {
      const problems = travellerProblems(guests, reservation, today);
      if (problems.length) {
        throw new UnprocessableEntityException(
          apiError("travellers", "Faltan datos de los viajeros", { problems }),
        );
      }
      await tx
        .update(reservations)
        .set({ onlineCheckin: guests, onlineCheckinAt: new Date(), updatedAt: new Date() })
        .where(eq(reservations.id, reservation.id));
    });
  }

  /**
   * De un token a su reserva. El hotel se averigua fuera de su aislamiento (no hay sesión);
   * a partir de ahí, todo va limitado a ese hotel.
   */
  private async withReservation<T>(
    token: string,
    ip: string,
    fn: (
      tx: Transaction,
      found: {
        reservation: typeof reservations.$inferSelect;
        hotelName: string;
        today: string;
      },
    ) => Promise<T>,
  ): Promise<T> {
    if (this.perIp.increment(ip) > CHECKIN_REQUESTS_PER_IP_PER_HOUR) {
      throw new HttpException(
        apiError("tooManyAttempts", "Demasiadas peticiones. Vuelve a probar dentro de una hora."),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const [owner] = await this.root
      .select({ hotelId: reservations.hotelId })
      .from(reservations)
      .where(eq(reservations.onlineCheckinToken, token));
    if (!owner) throw notFound();
    return withHotel(this.root, owner.hotelId, async (tx) => {
      const [row] = await tx
        .select({ reservation: reservations, hotel: hotels })
        .from(reservations)
        .innerJoin(hotels, eq(hotels.id, reservations.hotelId))
        .where(
          and(eq(reservations.hotelId, owner.hotelId), eq(reservations.onlineCheckinToken, token)),
        )
        .for("update", { of: reservations });
      if (!row) throw notFound();
      const today = todayIn(row.hotel.timezone);
      const open =
        row.reservation.status === "confirmed" &&
        today < row.reservation.checkOut &&
        !row.hotel.suspendedAt;
      if (!open) throw closed();
      return fn(tx, { reservation: row.reservation, hotelName: row.hotel.name, today });
    });
  }
}
