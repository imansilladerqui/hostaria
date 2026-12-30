import {
  addDays,
  type BulkRatesInput,
  type DailyRate,
  eachDate,
  isoWeekday,
  type RatesQuery,
} from "@hostaria/shared";
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, between, eq, sql } from "drizzle-orm";
import { ChannelOutbox } from "../channels/channelOutbox.js";
import { type Database, DB } from "../db/client.js";
import { dailyRates } from "../db/schema.js";

/** Postgres admite hasta 65.535 parámetros por consulta; 1.000 filas × 6 columnas va sobrado. */
const CHUNK_SIZE = 1000;

@Injectable()
export class DailyRatesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly channels: ChannelOutbox,
  ) {}

  list(hotelId: string, { from, to }: RatesQuery): Promise<DailyRate[]> {
    return this.db
      .select({
        ratePlanId: dailyRates.ratePlanId,
        roomTypeId: dailyRates.roomTypeId,
        date: dailyRates.date,
        amountCents: dailyRates.amountCents,
        minStay: dailyRates.minStay,
      })
      .from(dailyRates)
      .where(and(eq(dailyRates.hotelId, hotelId), between(dailyRates.date, from, to)))
      .orderBy(asc(dailyRates.date));
  }

  /**
   * UPSERT: inserta el precio de cada día o lo sobrescribe si ya existía
   * (ON CONFLICT sobre la clave primaria plan + tipo + fecha).
   * Todo en una transacción: o se aplican todos los días, o ninguno. Un cambio de temporada
   * a medias dejaría precios incoherentes en los portales.
   */
  async bulkSet(hotelId: string, input: BulkRatesInput): Promise<{ updated: number }> {
    const weekdays = new Set(input.weekdays);
    const dates = eachDate(input.from, input.to).filter(
      (date) => weekdays.size === 0 || weekdays.has(isoWeekday(date)),
    );
    const rows = dates.flatMap((date) =>
      input.roomTypeIds.map((roomTypeId) => ({
        hotelId,
        ratePlanId: input.ratePlanId,
        roomTypeId,
        date,
        amountCents: input.amountCents,
        minStay: input.minStay,
      })),
    );

    await this.db.transaction(async (tx) => {
      for (let start = 0; start < rows.length; start += CHUNK_SIZE) {
        await tx
          .insert(dailyRates)
          .values(rows.slice(start, start + CHUNK_SIZE))
          .onConflictDoUpdate({
            target: [dailyRates.ratePlanId, dailyRates.roomTypeId, dailyRates.date],
            set: {
              amountCents: sql`excluded.amount_cents`,
              minStay: sql`excluded.min_stay`,
              updatedAt: sql`now()`,
            },
          });
      }
      // Un tramo por tipo, de la primera a la última fecha tocada: los portales lo releen entero.
      const first = dates[0];
      const last = dates.at(-1);
      if (first && last) {
        for (const roomTypeId of input.roomTypeIds) {
          await this.channels.markDirty(tx, hotelId, roomTypeId, first, addDays(last, 1));
        }
      }
    });
    return { updated: rows.length };
  }
}
