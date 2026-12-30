import { randomBytes } from "node:crypto";
import { addDays, todayIn } from "@hostaria/shared";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { and, between, eq, isNotNull, isNull, lt, ne, type SQL } from "drizzle-orm";
import { ENV } from "../config/config.module.js";
import type { Env } from "../config/env.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { withHotel } from "../db/hotelScope.js";
import { hotels, reservations } from "../db/schema.js";
import { MAIL_CLIENT, type MailClient } from "../mail/mailClient.js";
import { checkinMail } from "./checkinMail.js";

/** La invitación sale como mucho estos días antes de llegar. */
export const INVITE_DAYS_BEFORE = 3;
/** Entre la invitación y el recordatorio pasa al menos esto. */
const REMIND_AFTER_HOURS = 24;
/** Solo de día en el hotel: nadie quiere un correo de madrugada. */
const SEND_FROM_HOUR = 10;
const SEND_UNTIL_HOUR = 20;

const hourIn = (timezone: string, now: Date) =>
  Number(
    new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: timezone })
      .formatToParts(now)
      .find((part) => part.type === "hour")?.value,
  );

/**
 * Los correos de check-in online. Como mucho DOS por reserva: la invitación (desde tres días
 * antes) y, solo si sigue sin hacerlo, un recordatorio el día antes. Nada a quien ya envió sus
 * datos, ha cancelado o no ha terminado de pagar.
 */
@Injectable()
export class CheckinReminderService {
  private readonly logger = new Logger(CheckinReminderService.name);

  constructor(
    @Inject(DB_ROOT) private readonly root: Database,
    @Inject(MAIL_CLIENT) private readonly mail: MailClient,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async sendDue(now = new Date()) {
    const open = await this.root.select().from(hotels).where(isNull(hotels.suspendedAt));
    let sent = 0;
    for (const hotel of open) {
      const hour = hourIn(hotel.timezone, now);
      if (hour < SEND_FROM_HOUR || hour >= SEND_UNTIL_HOUR) continue;
      const today = todayIn(hotel.timezone, now);
      const tomorrow = addDays(today, 1);
      // Primero los recordatorios: así quien recibe hoy la invitación no recibe otro.
      sent += await this.send(
        hotel,
        true,
        now,
        and(
          eq(reservations.checkIn, tomorrow),
          isNotNull(reservations.checkinInvitedAt),
          lt(
            reservations.checkinInvitedAt,
            new Date(now.getTime() - REMIND_AFTER_HOURS * 3_600_000),
          ),
          isNull(reservations.checkinRemindedAt),
        ),
      );
      sent += await this.send(
        hotel,
        false,
        now,
        and(
          between(reservations.checkIn, today, addDays(today, INVITE_DAYS_BEFORE)),
          isNull(reservations.checkinInvitedAt),
        ),
      );
    }
    return sent;
  }

  private async send(
    hotel: typeof hotels.$inferSelect,
    reminder: boolean,
    now: Date,
    due: SQL | undefined,
  ) {
    const column = reminder ? "checkinRemindedAt" : "checkinInvitedAt";
    const pending = and(
      eq(reservations.hotelId, hotel.id),
      eq(reservations.status, "confirmed"),
      isNotNull(reservations.guestEmail),
      ne(reservations.guestEmail, ""),
      isNull(reservations.onlineCheckinAt),
      isNull(reservations.paymentDueAt),
      due,
    );
    // Se apunta ANTES de enviar: dos procesos a la vez no mandan el mismo correo dos veces.
    const claimed = await withHotel(this.root, hotel.id, (tx) =>
      tx
        .update(reservations)
        .set({ [column]: now })
        .where(pending)
        .returning(),
    );
    let sent = 0;
    for (const row of claimed) {
      try {
        const token = row.onlineCheckinToken ?? randomBytes(32).toString("base64url");
        if (!row.onlineCheckinToken) {
          await this.update(hotel.id, row.id, { onlineCheckinToken: token });
        }
        await this.mail.send(
          checkinMail({
            to: row.guestEmail ?? "",
            link: `${this.env.WEB_ORIGIN}/checkin#${token}`,
            hotelName: hotel.name,
            guestName: row.guestName,
            checkIn: row.checkIn,
            reminder,
          }),
        );
        sent += 1;
      } catch (error) {
        // No salió: se libera para volver a intentarlo en la siguiente pasada.
        this.logger.warn(`Correo de check-in ${row.id}: ${(error as Error).message}`);
        await this.update(hotel.id, row.id, { [column]: null });
      }
    }
    return sent;
  }

  private update(hotelId: string, id: string, values: Partial<typeof reservations.$inferInsert>) {
    return withHotel(this.root, hotelId, (tx) =>
      tx.update(reservations).set(values).where(eq(reservations.id, id)),
    );
  }
}
