import { createHash, randomBytes } from "node:crypto";
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Env } from "../../kernel/config/env.js";
import { ENV } from "../../kernel/db/tokens.js";
import { guestLanguage } from "../../kernel/mail/language.js";
import { MailClient } from "../../kernel/mail/mailClient.js";
import { type Stay, StaysService } from "../hotels/index.js";
import { checkinMail, type Invitation } from "./mails.js";
import { links, registrations, settings, travellers } from "./schema.js";
import { CheckinDb } from "./scope.js";

/** The invitation leaves this many days before the arrival. */
const DAYS_BEFORE = 2;
/** The traveller registry is kept this long after the stay (Spain, RD 933/2021). */
const KEPT_YEARS = 3;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Links to check-ins, the emails that carry them, and forgetting what is no longer kept. */
@Injectable()
export class InvitationsService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(InvitationsService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly db: CheckinDb,
    private readonly stays: StaysService,
    private readonly mail: MailClient,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit() {
    this.stays.onConfirmation(async (hotelId, bookingId) => {
      if (!(await this.settingsOf(hotelId)).enabled) return undefined;
      const stay = await this.stays.find(hotelId, bookingId);
      if (!stay) return undefined;
      // Arriving soon, this message is the invitation: a second one would only repeat it.
      const soon = await this.stays.arriving(hotelId, DAYS_BEFORE);
      if (soon.some((each) => each.bookingId === bookingId)) {
        await this.claim(hotelId, bookingId, "invite");
      }
      return { link: await this.link(hotelId, bookingId), button: "Check in online" };
    });
  }

  onApplicationBootstrap() {
    const hourly = () =>
      this.run().catch((error: Error) => this.logger.warn(`Invitations: ${error.message}`));
    this.timer = setInterval(hourly, 60 * 60 * 1000).unref();
    // Not awaited: sending must not hold the start.
    void hourly();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async settingsOf(hotelId: string) {
    const [row] = await this.db.run({ hotelId }, (tx) =>
      tx.select().from(settings).where(eq(settings.hotelId, hotelId)),
    );
    return {
      enabled: row?.enabled ?? false,
      roomChoice: row?.roomChoice ?? false,
      color: row?.color ?? null,
      logo: row?.logo ? `data:image/png;base64,${row.logo}` : null,
    };
  }

  /** A new link each time. The ones already sent keep working. */
  async link(hotelId: string, bookingId: string) {
    const token = randomBytes(32).toString("base64url");
    await this.db.run({ hotelId }, (tx) =>
      tx.insert(links).values({ tokenHash: hashToken(token), hotelId, bookingId }),
    );
    // After the #: browsers never send it, so it reaches no server log.
    return `${this.env.PUBLIC_URL}/checkin#${token}`;
  }

  async send(hotelId: string, stay: Stay, kind: Invitation) {
    const { name, timezone } = await this.stays.hotel(hotelId);
    if (!stay.guest.email) return false;
    await this.mail.send(
      checkinMail(kind, {
        to: stay.guest.email,
        name: stay.guest.name,
        hotel: name,
        checkIn: stay.checkIn,
        checkOut: stay.checkOut,
        code: stay.code,
        link: await this.link(hotelId, stay.bookingId),
        language: guestLanguage(stay.guest.country, timezone),
      }),
    );
    return true;
  }

  /** Marks a message as sent. Only the first to ask gets a yes: nobody receives it twice. */
  async claim(hotelId: string, bookingId: string, kind: Invitation) {
    const column = kind === "invite" ? "invitedAt" : "remindedAt";
    return this.db.run({ hotelId }, async (tx) => {
      await tx.insert(registrations).values({ hotelId, bookingId }).onConflictDoNothing();
      const claimed = await tx
        .update(registrations)
        .set({ [column]: new Date() })
        .where(and(eq(registrations.bookingId, bookingId), isNull(registrations[column])))
        .returning({ bookingId: registrations.bookingId });
      return claimed.length > 0;
    });
  }

  /** Sends what is due and forgets what has expired. Nobody can start or skip it. */
  async run(now = new Date()) {
    const enabled = await this.db.run({ all: true }, (tx) =>
      tx.select().from(settings).where(eq(settings.enabled, true)),
    );
    for (const { hotelId } of enabled) await this.invite(hotelId);
    await this.purge(now);
  }

  private async invite(hotelId: string) {
    const { today } = await this.stays.hotel(hotelId);
    for (const stay of await this.stays.arriving(hotelId, DAYS_BEFORE)) {
      if (!stay.guest.email) continue;
      const [state] = await this.db.run({ hotelId }, (tx) =>
        tx.select().from(registrations).where(eq(registrations.bookingId, stay.bookingId)),
      );
      if (state?.submittedAt) continue;
      const kind = !state?.invitedAt ? "invite" : stay.checkIn === today ? "reminder" : undefined;
      // Not on the same day as the invitation.
      if (!kind || (kind === "reminder" && sameDay(state?.invitedAt, new Date()))) continue;
      if (!(await this.claim(hotelId, stay.bookingId, kind))) continue;
      try {
        await this.send(hotelId, stay, kind);
      } catch {
        // Already in the server log. It is tried again on the next round.
        await this.release(hotelId, stay.bookingId, kind);
      }
    }
  }

  private release(hotelId: string, bookingId: string, kind: Invitation) {
    const column = kind === "invite" ? "invitedAt" : "remindedAt";
    return this.db.run({ hotelId }, (tx) =>
      tx
        .update(registrations)
        .set({ [column]: null })
        .where(eq(registrations.bookingId, bookingId)),
    );
  }

  async purge(today = new Date()) {
    const limit = new Date(today);
    limit.setUTCFullYear(limit.getUTCFullYear() - KEPT_YEARS);
    const day = limit.toISOString().slice(0, 10);
    const known = await this.db.run({ all: true }, (tx) =>
      tx
        .select({ hotelId: registrations.hotelId, bookingId: registrations.bookingId })
        .from(registrations),
    );
    const byHotel = Map.groupBy(known, (row) => row.hotelId);
    for (const [hotelId, rows] of byHotel) {
      const ids = rows.map((row) => row.bookingId);
      const ended = await this.stays.endedBefore(hotelId, ids, day);
      if (ended.length === 0) continue;
      await this.db.run({ hotelId }, async (tx) => {
        await tx.delete(travellers).where(inArray(travellers.bookingId, ended));
        await tx.delete(links).where(inArray(links.bookingId, ended));
        await tx.delete(registrations).where(inArray(registrations.bookingId, ended));
      });
    }
  }
}

const sameDay = (first: Date | null | undefined, second: Date) =>
  first?.toDateString() === second.toDateString();
