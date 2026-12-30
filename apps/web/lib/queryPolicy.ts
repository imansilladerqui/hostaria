import type { QueryClient } from "@tanstack/react-query";

/**
 * Política de caché de todas las consultas, en un solo sitio. Cada dato se cachea según lo
 * rápido que cambia:
 *
 * - `staleTime`: cuánto tiempo el dato se da por bueno sin volver a pedirlo. Mientras está
 *   fresco, montar otra pantalla que lo use no hace ninguna petición.
 * - `gcTime`: cuánto se guarda en memoria cuando ninguna pantalla lo usa. Volver a una pantalla
 *   dentro de ese tiempo pinta al instante lo que había y, si estaba viejo, lo refresca detrás.
 */
export const CACHE = {
  /** Quién soy y con qué rol: cambia al iniciar o cerrar sesión, que ya limpia la caché. */
  session: { staleTime: 5 * 60_000, gcTime: 30 * 60_000 },
  /** Hotel, tipos, habitaciones, planes, políticas: los cambia dirección muy de vez en cuando. */
  catalog: { staleTime: 10 * 60_000, gcTime: 30 * 60_000 },
  /** Precios por día: dirección los toca a ratos, y una reserva nueva los consulta. */
  rates: { staleTime: 60_000, gcTime: 10 * 60_000 },
  /** Planning y reservas: otra recepcionista puede cambiarlos en cualquier momento. */
  live: { staleTime: 30_000, gcTime: 5 * 60_000 },
} as const;

/**
 * Qué regla de caché toca a cada consulta, según el primer elemento de su clave (su «ámbito»).
 * Es el único sitio donde se decide: el QueryClient la aplica a todas con `setQueryDefaults`,
 * y ningún hook la repite.
 *
 * El tipo `Scope` sale de aquí, y `defineQuery` exige que toda clave empiece por un `Scope`.
 * Una consulta nueva con un ámbito sin regla no compila: no se puede olvidar.
 */
export const POLICY = {
  me: CACHE.session,
  /** Mis hoteles: las cifras de hoy de cada uno. */
  "my-hotels": CACHE.live,
  hotel: CACHE.catalog,
  "room-types": CACHE.catalog,
  rooms: CACHE.catalog,
  "rate-plans": CACHE.catalog,
  "cancellation-policies": CACHE.catalog,
  rates: CACHE.rates,
  planning: CACHE.live,
  reservations: CACHE.live,
  /** Huéspedes y partes: recepción los cambia en cada check-in. */
  guests: CACHE.live,
  /** Facturas: se emiten en cada check-out, desde cualquier puesto. */
  invoices: CACHE.live,
  /** El check-in que abre un huésped con su enlace: no cambia mientras lo rellena. */
  "public-checkin": CACHE.session,
  /** La reserva online: el huésped necesita precio y sitio al día. */
  "public-booking": CACHE.live,
  booking: CACHE.live,
  "ai-actions": CACHE.live,
  /** El asistente de Bienvenida: cambia con cada paso que da dirección. */
  onboarding: CACHE.live,
  /** El enlace de alta que se está usando: no cambia mientras se rellena el formulario. */
  invitation: CACHE.session,
  /** El equipo del hotel: cambia cuando dirección invita o quita a alguien. */
  team: CACHE.live,
  /** La consola de la plataforma: altas que se usan en cualquier momento. */
  platform: CACHE.live,
  /** Los accesos de soporte al hotel: pocos, y el equipo de hostar.ia puede entrar en cualquier momento. */
  "support-accesses": CACHE.live,
} as const;

export type Scope = keyof typeof POLICY;

/** Una clave de caché: siempre empieza por su ámbito, p. ej. `["planning", from, to]`. */
export type ScopedKey = readonly [Scope, ...unknown[]];

/** El «middleware» de caché: una regla por ámbito, para todas las consultas a la vez. */
export const applyQueryPolicy = (client: QueryClient) => {
  for (const [scope, rule] of Object.entries(POLICY)) client.setQueryDefaults([scope], rule);
};
