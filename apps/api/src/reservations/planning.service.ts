import {
  addDays,
  eachDate,
  formatReservationCode,
  type Planning,
  type PlanningQuery,
} from "@hostaria/shared";
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, gt, lt, ne, sql } from "drizzle-orm";
import { type Database, DB } from "../db/client.js";
import { reservations, rooms, roomTypes } from "../db/schema.js";

/**
 * Todo lo que pinta la pantalla de planning en UNA petición: tipos, habitaciones, reservas
 * del rango y cuántas quedan libres cada noche.
 *
 * Tres consultas pequeñas, cada una con su índice, lanzadas A LA VEZ (no dependen entre sí).
 * Las noches ocupadas se cuentan aquí con las reservas ya leídas: contarlas otra vez en SQL
 * sería leer las mismas filas dos veces.
 */
@Injectable()
export class PlanningService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async get(hotelId: string, { from, to }: PlanningQuery): Promise<Planning> {
    const [types, roomRows, reservationRows] = await Promise.all([
      this.db
        .select({ id: roomTypes.id, code: roomTypes.code, name: roomTypes.name })
        .from(roomTypes)
        .where(and(eq(roomTypes.hotelId, hotelId), eq(roomTypes.active, true)))
        .orderBy(asc(roomTypes.sortOrder), asc(roomTypes.code)),
      this.db
        .select({
          id: rooms.id,
          roomTypeId: rooms.roomTypeId,
          number: rooms.number,
          floor: rooms.floor,
        })
        .from(rooms)
        .where(and(eq(rooms.hotelId, hotelId), eq(rooms.active, true)))
        .orderBy(asc(rooms.number)),
      // Solo las columnas que pinta el planning: menos bytes desde Postgres y hacia el navegador.
      this.db
        .select({
          id: reservations.id,
          code: reservations.code,
          status: reservations.status,
          source: reservations.source,
          roomTypeId: reservations.roomTypeId,
          roomId: reservations.roomId,
          checkIn: reservations.checkIn,
          checkOut: reservations.checkOut,
          guestName: reservations.guestName,
          totalCents: reservations.totalCents,
        })
        .from(reservations)
        .where(
          and(
            eq(reservations.hotelId, hotelId),
            ne(reservations.status, "cancelled"),
            lt(reservations.checkIn, sql`${to}::date + 1`),
            gt(reservations.checkOut, from),
          ),
        )
        .orderBy(asc(reservations.checkIn)),
    ]);
    if (types.length === 0) return { from, to, roomTypes: [], reservations: [] };

    // Noches vendidas por tipo, solo dentro del rango: [llegada, salida) recortado a [from, to].
    const bookedBy = new Map<string, number>();
    for (const reservation of reservationRows) {
      const first = reservation.checkIn > from ? reservation.checkIn : from;
      const last = addDays(reservation.checkOut, -1) < to ? addDays(reservation.checkOut, -1) : to;
      for (let date = first; date <= last; date = addDays(date, 1)) {
        const key = `${reservation.roomTypeId}|${date}`;
        bookedBy.set(key, (bookedBy.get(key) ?? 0) + 1);
      }
    }
    const dates = eachDate(from, to);

    return {
      from,
      to,
      roomTypes: types.map((type) => {
        const typeRooms = roomRows.filter((room) => room.roomTypeId === type.id);
        return {
          ...type,
          rooms: typeRooms.map(({ id, number, floor }) => ({ id, number, floor })),
          free: dates.map((date) => ({
            date,
            free: typeRooms.length - (bookedBy.get(`${type.id}|${date}`) ?? 0),
          })),
        };
      }),
      reservations: reservationRows.map((row) => ({
        ...row,
        code: formatReservationCode(row.code),
      })),
    };
  }
}
