import { type IsoDate, stayNights } from "@hostaria/shared";
import { ConflictException, UnprocessableEntityException } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import type { Transaction } from "../db/hotelScope.js";
import { rooms, roomTypes } from "../db/schema.js";

export type { Transaction };

/**
 * El corazón contra el overbooking.
 *
 * 1. `SELECT … FOR UPDATE` bloquea la fila del tipo de habitación hasta el final de la
 *    transacción. Otra reserva del mismo tipo que llegue a la vez espera en esta línea.
 * 2. Con el bloqueo puesto, contamos: habitaciones activas del tipo frente a reservas
 *    activas que ocupan cada noche. Si alguna noche está llena, no hay venta.
 *
 * Sin el paso 1, dos peticiones simultáneas contarían "queda 1 libre" a la vez y las dos
 * insertarían: la condición de carrera clásica de comprobar y luego escribir. Con el
 * bloqueo, la segunda cuenta después de que la primera haya confirmado su reserva.
 *
 * Solo se bloquea ESE tipo en ESE hotel: reservas de otros tipos u hoteles no esperan.
 */
export const lockRoomType = async (tx: Transaction, hotelId: string, roomTypeId: string) => {
  const [type] = await tx
    .select({ id: roomTypes.id, maxOccupancy: roomTypes.maxOccupancy, active: roomTypes.active })
    .from(roomTypes)
    .where(and(eq(roomTypes.id, roomTypeId), eq(roomTypes.hotelId, hotelId)))
    .for("update");
  if (!type)
    throw new UnprocessableEntityException(
      apiError("roomTypeMissing", "El tipo de habitación no existe en este hotel"),
    );
  return type;
};

type Stay = {
  roomTypeId: string;
  checkIn: IsoDate;
  checkOut: IsoDate;
  ignoreReservationId?: string;
};

/**
 * Las noches de la estancia en las que el tipo ya está lleno, sin contar esta reserva.
 * Debe llamarse DESPUÉS de lockRoomType, dentro de la misma transacción.
 */
export const fullNights = async (tx: Transaction, stay: Stay) => (await nightLoad(tx, stay)).full;

/** Debe llamarse DESPUÉS de lockRoomType, dentro de la misma transacción. */
export const assertAvailable = async (tx: Transaction, stay: Stay) => {
  const { full, total } = await nightLoad(tx, stay);
  if (full.length > 0) {
    throw new ConflictException(
      apiError("noAvailability", "No hay disponibilidad para esas noches", { nights: full }),
    );
  }
  return { capacity: total, nights: stayNights(stay.checkIn, stay.checkOut) };
};

/** Cuántas habitaciones del tipo quedan libres TODAS las noches de la estancia. */
export const freeRooms = async (tx: Transaction, stay: Stay) => {
  const { total, busiest } = await nightLoad(tx, stay);
  return Math.max(total - busiest, 0);
};

const nightLoad = async (tx: Transaction, stay: Stay) => {
  const [capacity] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(rooms)
    .where(and(eq(rooms.roomTypeId, stay.roomTypeId), eq(rooms.active, true)));

  const ignore = stay.ignoreReservationId ? sql`and r.id <> ${stay.ignoreReservationId}` : sql``;
  // Una fila por noche de la estancia con cuántas reservas activas la ocupan.
  const booked = await tx.execute<{ date: string; booked: number }>(sql`
    select to_char(night, 'YYYY-MM-DD') as date, count(r.id)::int as booked
    from generate_series(${stay.checkIn}::date, ${stay.checkOut}::date - 1, interval '1 day') as night
    left join reservations r
      on r.room_type_id = ${stay.roomTypeId}
      and r.status <> 'cancelled'
      and r.check_in <= night and r.check_out > night
      ${ignore}
    group by night
    order by night`);

  const total = capacity?.total ?? 0;
  const full = booked.rows.filter((night) => night.booked >= total).map((night) => night.date);
  return { full, total, busiest: Math.max(0, ...booked.rows.map((night) => night.booked)) };
};
