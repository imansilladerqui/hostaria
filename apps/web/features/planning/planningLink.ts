import { type IsoDate, isoDateSchema } from "@hostaria/shared";
import { z } from "zod";

/**
 * Enlaces al Planning en un día y con una habitación abierta: `/planning?day=…&room=…`.
 * La URL es el contrato entre pantallas: Reservas y el Resumen solo saben construirla, y el
 * Planning solo sabe leerla. Ninguna pantalla importa el estado de otra.
 */
export const planningHref = (day: IsoDate, roomId?: string | null) => {
  const params = new URLSearchParams({ day });
  if (roomId) params.set("room", roomId);
  return `/planning?${params}`;
};

/**
 * El enlace de una reserva: si ya está alojada, se abre HOY (lo que importa es dónde está
 * ahora); si no, el día que llega.
 */
export const stayHref = (
  stay: { checkIn: IsoDate; checkOut: IsoDate; roomId: string | null },
  today: IsoDate,
) =>
  planningHref(stay.checkIn < today && stay.checkOut > today ? today : stay.checkIn, stay.roomId);

/** Lo que venga mal escrito en la URL se ignora: se abre hoy, sin habitación. */
export const readPlanningLink = (search: string) => {
  const params = new URLSearchParams(search);
  const day = isoDateSchema.safeParse(params.get("day"));
  const room = z.uuid().safeParse(params.get("room"));
  return {
    day: day.success ? (day.data as IsoDate) : null,
    roomId: room.success ? room.data : null,
  };
};
