import { addDays, type IsoDate, stayNights } from "@hostaria/shared";
import { UnrecoverableError } from "bullmq";
import { and, asc, eq, gte, lt, sql } from "drizzle-orm";
import type { Database } from "../db/client.js";
import { type Transaction, withHotel } from "../db/hotelScope.js";
import { channelUpdates, dailyRates, ratePlans, rooms } from "../db/schema.js";
import {
  type AvailabilityRange,
  type ChannelClient,
  ChannelRejectedError,
  type RateRange,
} from "./channelClient.js";
import { ensureRoomType } from "./channelMapping.js";
import { CHANNEL_MAX_ATTEMPTS, type ChannelJob } from "./channelOutbox.js";

type Deps = { root: Database; client: ChannelClient };

type AriDay = {
  date: IsoDate;
  /** Habitaciones libres esa noche: nunca negativo, aunque haya overbooking. */
  available: number;
  rates: { ratePlanId: string; amountCents: number; minStay: number }[];
};

/** Noches seguidas con el mismo valor, en un solo tramo: un año cabe en pocas líneas. */
export const toRanges = <T>(days: { date: IsoDate; value: T }[]) => {
  const ranges: { from: IsoDate; to: IsoDate; value: T }[] = [];
  for (const { date, value } of days) {
    const last = ranges.at(-1);
    if (
      last &&
      addDays(last.to, 1) === date &&
      JSON.stringify(last.value) === JSON.stringify(value)
    )
      last.to = date;
    else ranges.push({ from: date, to: date, value });
  }
  return ranges;
};

/**
 * El estado de un tipo de habitación noche a noche, leído AHORA: cuántas libres y a qué
 * precio en cada plan activo. Por eso enviar dos veces da lo mismo y el último envío siempre
 * lleva el dato bueno.
 */
const ariFor = async (
  tx: Transaction,
  roomTypeId: string,
  from: IsoDate,
  to: IsoDate,
): Promise<AriDay[]> => {
  const [capacity] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(rooms)
    .where(and(eq(rooms.roomTypeId, roomTypeId), eq(rooms.active, true)));
  const booked = await tx.execute<{ date: string; booked: number }>(sql`
    select to_char(night, 'YYYY-MM-DD') as date, count(r.id)::int as booked
    from generate_series(${from}::date, ${to}::date - 1, interval '1 day') as night
    left join reservations r
      on r.room_type_id = ${roomTypeId}
      and r.status <> 'cancelled'
      and r.check_in <= night and r.check_out > night
    group by night`);
  const bookedBy = new Map(booked.rows.map((row) => [row.date, row.booked]));
  const prices = await tx
    .select({
      date: dailyRates.date,
      ratePlanId: dailyRates.ratePlanId,
      amountCents: dailyRates.amountCents,
      minStay: dailyRates.minStay,
    })
    .from(dailyRates)
    .innerJoin(ratePlans, eq(ratePlans.id, dailyRates.ratePlanId))
    .where(
      and(
        eq(dailyRates.roomTypeId, roomTypeId),
        eq(ratePlans.active, true),
        gte(dailyRates.date, from),
        lt(dailyRates.date, to),
      ),
    )
    .orderBy(asc(dailyRates.date));
  const total = capacity?.total ?? 0;
  return stayNights(from, to).map((date) => ({
    date,
    available: Math.max(total - (bookedBy.get(date) ?? 0), 0),
    rates: prices
      .filter((price) => price.date === date)
      .map(({ ratePlanId, amountCents, minStay }) => ({ ratePlanId, amountCents, minStay })),
  }));
};

/**
 * Envía un tramo pendiente. Lo llama el worker por cada trabajo de la cola.
 * - Enviado: `sent`. Si BullMQ repite el trabajo, el tramo ya no está pendiente y no se envía.
 * - Error de red: lanza, y BullMQ reintenta con espera.
 * - Sin Channex, datos rechazados o último intento: `failed` y sin más reintentos.
 */
export const processChannelJob = async (deps: Deps, job: ChannelJob, attempt = 1) => {
  const fail = async (message: string, final: boolean) => {
    await withHotel(deps.root, job.hotelId, (tx) =>
      tx
        .update(channelUpdates)
        .set({
          attempts: sql`${channelUpdates.attempts} + 1`,
          lastError: message,
          ...(final ? { status: "failed" as const } : {}),
        })
        .where(eq(channelUpdates.id, job.updateId)),
    );
  };

  try {
    const [update] = await withHotel(deps.root, job.hotelId, (tx) =>
      tx.select().from(channelUpdates).where(eq(channelUpdates.id, job.updateId)),
    );
    if (update?.status !== "pending") return;
    // Lo que falte en Channex se crea antes, en su propia transacción: así queda apuntado
    // aunque el envío falle después.
    const target = await withHotel(deps.root, job.hotelId, (tx) =>
      ensureRoomType(tx, deps.client, job.hotelId, update.roomTypeId),
    );
    if (!target) throw new ChannelRejectedError("El hotel no está conectado a los portales");
    if ("failure" in target) throw target.failure;

    const days = await withHotel(deps.root, job.hotelId, (tx) =>
      ariFor(tx, update.roomTypeId, update.dateFrom, update.dateTo),
    );
    const availability: AvailabilityRange[] = toRanges(
      // Un hotel de baja manda 0 libres: los portales dejan de vender, sin borrar nada.
      days.map((day) => ({ date: day.date, value: target.suspended ? 0 : day.available })),
    ).map(({ from, to, value }) => ({ roomTypeId: target.id, from, to, available: value }));
    const rates: RateRange[] = Object.entries(target.rates).flatMap(([ourId, ratePlanId]) =>
      toRanges(
        days.flatMap((day) => {
          const rate = day.rates.find((candidate) => candidate.ratePlanId === ourId);
          return rate ? [{ date: day.date, value: [rate.amountCents, rate.minStay] as const }] : [];
        }),
      ).map(({ from, to, value: [amountCents, minStay] }) => ({
        ratePlanId,
        from,
        to,
        amountCents,
        minStay,
      })),
    );
    await deps.client.pushAri(target.propertyId, availability, rates);
  } catch (error) {
    const message = (error as Error).message;
    const final = error instanceof ChannelRejectedError || attempt >= CHANNEL_MAX_ATTEMPTS;
    await fail(message, final);
    throw final ? new UnrecoverableError(message) : error;
  }
  await withHotel(deps.root, job.hotelId, (tx) =>
    tx
      .update(channelUpdates)
      .set({
        status: "sent",
        sentAt: new Date(),
        attempts: sql`${channelUpdates.attempts} + 1`,
        lastError: null,
      })
      .where(eq(channelUpdates.id, job.updateId)),
  );
};
