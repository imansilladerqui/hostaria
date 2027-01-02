import { HttpException, HttpStatus, Inject, Injectable, Logger } from "@nestjs/common";
import { asc, eq } from "drizzle-orm";
import { ModelClient } from "../../kernel/ai/model.js";
import { Tracer } from "../../kernel/ai/trace.js";
import type { Env } from "../../kernel/config/env.js";
import { ENV } from "../../kernel/db/tokens.js";
import { guestLanguage } from "../../kernel/mail/language.js";
import { MailClient } from "../../kernel/mail/mailClient.js";
import { WindowCounter } from "../../kernel/windowCounter.js";
import { type Stay, StaysService } from "../hotels/index.js";
import { hashToken, InvitationsService } from "./invitations.service.js";
import { checkinDoneMail } from "./mails.js";
import { qrDataUrl, qrPng } from "./qr.js";
import { links, registrations, travellers } from "./schema.js";
import { CheckinDb } from "./scope.js";
import { type CheckinInput, missing, type TravellerInput } from "./traveller.js";

const MAX_LINKS_PER_HOUR = 3;

const fail = (status: HttpStatus, code: string, message: string) =>
  new HttpException({ code, message }, status);

/** The same answer for a wrong link, a cancelled booking and a hotel that turned this off. */
const unknown = () => fail(HttpStatus.NOT_FOUND, "badLink", "This check-in link does not work");

/** A document is taken in and never given back whole. */
const ending = (value: string | null) => (value ? value.slice(-3) : null);

/** What the holder of a link may see and do: their own booking, and nothing else. */
@Injectable()
export class GuestService {
  private readonly logger = new Logger(GuestService.name);
  private readonly asked = new WindowCounter(60 * 60 * 1000);

  constructor(
    private readonly db: CheckinDb,
    private readonly stays: StaysService,
    private readonly invitations: InvitationsService,
    @Inject(ENV) private readonly env: Env,
    private readonly mail: MailClient,
    private readonly model: ModelClient,
    private readonly tracer: Tracer,
  ) {}

  /** A hotel's face, for the page where its guests ask for their link. */
  async hotel(hotelId: string) {
    const settings = await this.invitations.settingsOf(hotelId);
    if (!settings.enabled) throw unknown();
    const { name, city } = await this.stays.hotel(hotelId);
    return { name, city, color: settings.color, logo: settings.logo };
  }

  /** A booking that can still be checked in, named by its code and the guest's email. */
  private async booked(hotelId: string, code: string, email: string) {
    if (!(await this.invitations.settingsOf(hotelId)).enabled) return undefined;
    const stay = await this.stays.byCode(hotelId, code, email);
    return stay?.status === "confirmed" ? stay : undefined;
  }

  /**
   * Emails the link to whoever booked. Nothing is said about whether the booking exists, and
   * sending is not waited for, so the time taken says nothing either.
   */
  async request(hotelId: string, code: string, email: string) {
    const stay = await this.booked(hotelId, code, email);
    // Per booking, whoever asks and from wherever: a guest's inbox is not to be filled.
    if (!stay || this.asked.increment(stay.bookingId) > MAX_LINKS_PER_HOUR) return;
    void this.invitations
      .send(hotelId, stay, "invite")
      .then(() => this.invitations.claim(hotelId, stay.bookingId, "invite"))
      .catch((error: Error) => this.logger.warn(`Link not sent: ${error.message}`));
  }

  /** For a hotel's own server: the guest's token, to fill in the check-in on the hotel's site. */
  async session(hotelId: string, code: string, email: string) {
    const stay = await this.booked(hotelId, code, email);
    if (!stay) {
      throw fail(
        HttpStatus.NOT_FOUND,
        "noBooking",
        "No booking to check in with that code and email",
      );
    }
    const url = await this.invitations.link(hotelId, stay.bookingId);
    return { token: url.slice(url.indexOf("#") + 1), url };
  }

  /** The booking a link opens, while its check-in is open. */
  private async open(token: string) {
    const [link] = await this.db.run({ all: true }, (tx) =>
      tx
        .select()
        .from(links)
        .where(eq(links.tokenHash, hashToken(token))),
    );
    if (!link) throw unknown();
    const { hotelId, bookingId } = link;
    const settings = await this.invitations.settingsOf(hotelId);
    const stay = await this.stays.find(hotelId, bookingId);
    if (!settings.enabled || !stay || stay.status === "cancelled" || stay.status === "no_show") {
      throw unknown();
    }
    const hotel = await this.stays.hotel(hotelId);
    if (stay.status !== "confirmed" || stay.checkOut <= hotel.today) {
      throw fail(HttpStatus.CONFLICT, "closed", "Online check-in is closed for this booking");
    }
    return { hotelId, bookingId, settings, stay, hotel };
  }

  async show(token: string) {
    const { hotelId, bookingId, settings, stay, hotel } = await this.open(token);
    const { state, people } = await this.db.run({ hotelId }, async (tx) => ({
      state: (
        await tx.select().from(registrations).where(eq(registrations.bookingId, bookingId))
      )[0],
      people: await tx
        .select()
        .from(travellers)
        .where(eq(travellers.bookingId, bookingId))
        .orderBy(asc(travellers.position)),
    }));
    const qr = state?.submittedAt ? qrDataUrl(this.env.PUBLIC_URL, hotelId, bookingId) : null;
    return {
      hotel: { name: hotel.name, city: hotel.city, color: settings.color, logo: settings.logo },
      code: stay.code,
      qr,
      guest: stay.guest,
      checkIn: stay.checkIn,
      checkOut: stay.checkOut,
      category: stay.room.category,
      roomChoice: settings.roomChoice,
      // The number is only told where the hotel lets the guest choose.
      room: settings.roomChoice ? { id: stay.room.id, number: stay.room.number } : null,
      submitted: Boolean(state?.submittedAt),
      /** Whether the check-in can also be done talking. */
      chat: this.model.ready && !state?.submittedAt && !(await this.tracer.isOff(hotelId)),
      arrivalTime: state?.arrivalTime ?? null,
      travellers: people.map(
        ({
          hotelId: _,
          bookingId: __,
          position: ___,
          documentNumber,
          documentSupport,
          ...rest
        }) => ({
          ...rest,
          documentEnding: ending(documentNumber),
          hasSupport: Boolean(documentSupport),
        }),
      ),
    };
  }

  /** What a conversation about this check-in needs to know. Opens only with a working link. */
  async about(token: string) {
    const { hotelId, bookingId, stay, hotel } = await this.open(token);
    const { name, city, today } = hotel;
    const { checkIn, checkOut, guest } = stay;
    return {
      hotelId,
      bookingId,
      hotel: { name, city, today },
      checkIn,
      checkOut,
      email: guest.email,
    };
  }

  async save(token: string, input: CheckinInput) {
    const { hotelId, bookingId, stay, hotel } = await this.open(token);
    const { people, first } = await this.db.run({ hotelId }, async (tx) => {
      // Held until the end: two saves at once must not both be the first.
      const [state] = await tx
        .select()
        .from(registrations)
        .where(eq(registrations.bookingId, bookingId))
        .for("update");
      const before = await tx.select().from(travellers).where(eq(travellers.bookingId, bookingId));
      const saved = new Map(before.map((person) => [person.id, person]));
      const merged = input.travellers.map(({ id, ...person }): TravellerInput => {
        const old = id ? saved.get(id) : undefined;
        // A kept document stays with its type: another type needs its own number.
        const same = old && old.documentType === person.documentType;
        return {
          ...person,
          documentNumber: person.documentNumber ?? (same ? old.documentNumber : null),
          documentSupport: person.documentSupport ?? (same ? old.documentSupport : null),
        };
      });
      const problem = missing(merged, stay.checkIn, hotel.today);
      if (problem) throw fail(HttpStatus.UNPROCESSABLE_ENTITY, "incomplete", problem);
      await tx.delete(travellers).where(eq(travellers.bookingId, bookingId));
      await tx
        .insert(travellers)
        .values(merged.map((person, position) => ({ ...person, hotelId, bookingId, position })));
      const done = { arrivalTime: input.arrivalTime, submittedAt: new Date() };
      await tx
        .insert(registrations)
        .values({ hotelId, bookingId, ...done })
        .onConflictDoUpdate({ target: registrations.bookingId, set: done });
      return { people: merged, first: !state?.submittedAt };
    });
    const [lead] = people;
    if (lead) {
      await this.stays.fillGuest(hotelId, bookingId, {
        phone: lead.phone,
        country: lead.country,
        document: lead.documentNumber,
      });
    }
    // Once: correcting the details later does not send it again.
    if (first) {
      await this.confirm(hotelId, bookingId, hotel.name, stay).catch((error: Error) =>
        this.logger.warn(`Confirmation not sent: ${error.message}`),
      );
    }
  }

  /** To the email of the booking, never to one typed in the form: that could be anybody's. */
  private async confirm(hotelId: string, bookingId: string, hotel: string, stay: Stay) {
    if (!stay.guest.email) return;
    await this.mail.send(
      checkinDoneMail({
        to: stay.guest.email,
        name: stay.guest.name,
        hotel,
        checkIn: stay.checkIn,
        checkOut: stay.checkOut,
        code: stay.code,
        language: guestLanguage(stay.guest.country, (await this.stays.hotel(hotelId)).timezone),
        qr: await qrPng(this.env.PUBLIC_URL, hotelId, bookingId),
      }),
    );
  }

  async rooms(token: string) {
    const { hotelId, bookingId, settings, stay } = await this.open(token);
    if (!settings.roomChoice) throw unknown();
    return { current: stay.room.id, rooms: await this.stays.roomChoices(hotelId, bookingId) };
  }

  async choose(token: string, roomId: string) {
    const { hotelId, bookingId, settings } = await this.open(token);
    if (!settings.roomChoice) throw unknown();
    await this.stays.chooseRoom(hotelId, bookingId, roomId);
  }
}
