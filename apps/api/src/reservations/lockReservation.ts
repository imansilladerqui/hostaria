import { NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import type { Transaction } from "../db/hotelScope.js";
import { reservations } from "../db/schema.js";

export const reservationNotFound = () =>
  new NotFoundException(apiError("reservationNotFound", "Reserva no encontrada"));

/**
 * Lee la reserva y la bloquea hasta el final de la transacción: dos personas (o una persona y
 * la IA) cambiándola a la vez no se pisan. La usan reservas y el check-in/check-out.
 */
export const lockReservation = async (tx: Transaction, hotelId: string, id: string) => {
  const [row] = await tx
    .select()
    .from(reservations)
    .where(and(eq(reservations.id, id), eq(reservations.hotelId, hotelId)))
    .for("update");
  if (!row) throw reservationNotFound();
  return row;
};
