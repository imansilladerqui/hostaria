import { z } from "zod";
import { isoDateSchema } from "./dates.js";
import { roleSchema } from "./roles.js";

export const loginSchema = z.object({
  email: z.email().transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** Lo que la API devuelve sobre la sesión actual: quién eres y en qué hotel actúas. */
/** Los idiomas del panel. Es una preferencia de cada usuario, no del hotel. */
export const localeSchema = z.enum(["es", "en"]);
export type UserLocale = z.infer<typeof localeSchema>;

export const meSchema = z.object({
  user: z.object({
    id: z.uuid(),
    email: z.email(),
    name: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    /** null: aún no lo eligió, y el panel sigue el idioma del navegador. */
    locale: localeSchema.nullable(),
  }),
  /** null: admin de la plataforma sin hotel propio. Su panel es solo la consola. */
  hotel: z
    .object({
      id: z.uuid(),
      name: z.string(),
      /** Terminó el asistente de Bienvenida. Mientras no, el panel se lo recuerda a dirección. */
      onboarded: z.boolean(),
    })
    .nullable(),
  role: roleSchema.nullable(),
  /** Es del equipo de hostar.ia: el panel enseña la consola de la plataforma. */
  platformAdmin: z.boolean(),
  /** Modo soporte: un admin dentro de un hotel ajeno, solo para mirar y configurar. */
  support: z.boolean(),
  /** El aviso de la plataforma para todos los hoteles, o null si no hay. */
  announcement: z.string().nullable(),
});
export type Me = z.infer<typeof meSchema>;

/** Lo que el propio usuario puede cambiar de sí mismo. */
/**
 * Lo que cada persona cambia de sí misma: su idioma, o su nombre y apellidos (van juntos:
 * con los dos se recalcula el nombre que se enseña y el que queda en los registros).
 */
export const updateMeSchema = z.union([
  z.object({ locale: localeSchema }),
  z.object({
    firstName: z.string().trim().min(1).max(60),
    lastName: z.string().trim().min(1).max(80),
  }),
]);
export type UpdateMeInput = z.infer<typeof updateMeSchema>;

/** Cambiar de hotel sin cerrar la sesión. La API comprueba que tengas un rol en él. */
export const switchHotelSchema = z.object({ hotelId: z.uuid() });
export type SwitchHotelInput = z.infer<typeof switchHotelSchema>;

/**
 * Cada hotel en el que tienes un rol, con su estado de hoy: lo que pinta «Mis hoteles».
 * Las cifras se calculan con el «hoy» de cada hotel (su zona horaria).
 */
export const myHotelSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  role: roleSchema,
  /** El hotel de esta sesión. */
  current: z.boolean(),
  currency: z.string(),
  today: isoDateSchema,
  rooms: z.number().int(),
  /** Reservas que duermen esta noche (con o sin habitación asignada). */
  occupiedTonight: z.number().int(),
  arrivals: z.number().int(),
  departures: z.number().int(),
  /** Lo vendido para los próximos 30 días, noche a noche, en céntimos. */
  revenueCents: z.number().int(),
  /** Llegadas de los próximos 7 días que aún no tienen habitación. */
  withoutRoom: z.number().int(),
  /** Noches de los próximos 30 días sin precio (plan activo × tipo activo): no se pueden vender. */
  missingPrices: z.number().int(),
});
export type MyHotel = z.infer<typeof myHotelSchema>;
