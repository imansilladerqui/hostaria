import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import { sql } from "drizzle-orm";
import { bookings, guests } from "./schema.js";
import { HotelsDb } from "./scope.js";

/** The traveller registry is kept this long after the stay (Spain, RD 933/2021). */
const DETAILS_YEARS = 3;
/** Accounting records, and the name they belong to, this long (Código de Comercio, art. 30). */
const NAME_YEARS = 6;
export const REMOVED_GUEST = "Removed guest";

const yearsBefore = (date: Date, years: number) => {
  const before = new Date(date);
  before.setUTCFullYear(before.getUTCFullYear() - years);
  return before.toISOString().slice(0, 10);
};

/** The last day of a guest's latest booking, or the day they were added if they never had one. */
const lastSeen = sql`coalesce(
  (select max(${bookings.checkOut}) from ${bookings} where ${bookings.guestId} = ${guests.id}),
  ${guests.createdAt}::date)`;

/**
 * Forgets guests once the law no longer asks to keep them. Bookings and payments stay, so the
 * hotel's figures do not change. It runs by itself: nobody can start or skip it.
 */
@Injectable()
export class RetentionService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RetentionService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly db: HotelsDb) {}

  async onApplicationBootstrap() {
    const daily = () =>
      this.purge().catch((error: Error) => this.logger.warn(`Guests not purged: ${error.message}`));
    this.timer = setInterval(daily, 24 * 60 * 60 * 1000).unref();
    await daily();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async purge(today = new Date()) {
    await this.db.run({ all: true }, async (tx) => {
      await tx
        .update(guests)
        .set({ email: null, phone: null, country: null, document: null })
        .where(
          sql`${lastSeen} < ${yearsBefore(today, DETAILS_YEARS)}
            and num_nonnulls(${guests.email}, ${guests.phone}, ${guests.country}, ${guests.document}) > 0`,
        );
      await tx
        .update(guests)
        .set({ name: REMOVED_GUEST })
        .where(
          sql`${lastSeen} < ${yearsBefore(today, NAME_YEARS)} and ${guests.name} <> ${REMOVED_GUEST}`,
        );
    });
  }
}
