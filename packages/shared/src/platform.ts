import { z } from "zod";
import { jobTitleSchema } from "./onboarding.js";

/**
 * La consola de hostar.ia (/plataforma): solo para el equipo de la plataforma, no para los
 * hoteles. Desde aquí se invitan hoteles nuevos, se ve cómo van y se ajusta lo poco que
 * cambia en el día a día. Las claves (correo, IA, base de datos) NO están aquí: viven en
 * variables de entorno, para que una sesión de admin robada no pueda desviar dinero ni correos.
 */

export const INVITATION_STATUSES = ["pending", "used", "expired"] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const platformInviteSchema = z.object({
  email: z.email().transform((value) => value.toLowerCase()),
  jobTitle: jobTitleSchema,
  hotelName: z.string().trim().max(120).optional(),
  /** Para nosotros: quién lo pidió y por dónde. El hotel no lo ve. */
  note: z.string().trim().max(500).optional(),
});
export type PlatformInviteInput = z.infer<typeof platformInviteSchema>;

export const platformInvitationSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  jobTitle: jobTitleSchema,
  hotelName: z.string().nullable(),
  note: z.string().nullable(),
  status: z.enum(INVITATION_STATUSES),
  expiresAt: z.iso.datetime({ offset: true }),
  createdAt: z.iso.datetime({ offset: true }),
  usedAt: z.iso.datetime({ offset: true }).nullable(),
  /** El hotel que nació del enlace, si ya se usó. */
  hotel: z.object({ id: z.uuid(), name: z.string() }).nullable(),
});
export type PlatformInvitation = z.infer<typeof platformInvitationSchema>;

export const platformHotelSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
  onboarded: z.boolean(),
  members: z.number().int(),
  rooms: z.number().int(),
  reservations: z.number().int(),
  /** Lo gastado en IA este mes, en millonésimas de dólar. */
  aiSpentMicros: z.number(),
  /** Dado de baja: nadie del hotel entra y deja de vender. NULL = activo. */
  suspendedAt: z.iso.datetime({ offset: true }).nullable(),
  suspensionReason: z.string().nullable(),
  /** Ya tiene su propiedad en Channex: recibe reservas de los portales. */
  channelConnected: z.boolean(),
});
export type PlatformHotel = z.infer<typeof platformHotelSchema>;

/** Dar de baja pide el motivo y el nombre del hotel escrito a mano, para no hacerlo por error. */
export const suspendHotelSchema = z.object({
  reason: z.string().trim().min(3).max(300),
  confirmName: z.string().trim().min(1).max(200),
});
export type SuspendHotelInput = z.infer<typeof suspendHotelSchema>;

// ─── Registro de lo que hace el equipo de la plataforma ────────────────────

export const PLATFORM_ACTIONS = [
  "hotel_invited",
  "invitation_resent",
  "invitation_revoked",
  "request_invited",
  "request_dismissed",
  "settings_updated",
  "hotel_suspended",
  "hotel_channel_connected",
  "hotel_reactivated",
  "support_started",
  "support_ended",
  "support_change",
  "translation_updated",
  "guests_anonymized",
] as const;
export type PlatformAction = (typeof PLATFORM_ACTIONS)[number];

export const platformEventSchema = z.object({
  id: z.uuid(),
  action: z.enum(PLATFORM_ACTIONS),
  /** Quién lo hizo. Se guarda el email del momento: si la cuenta se borra, el registro queda. */
  actorName: z.string(),
  actorEmail: z.string(),
  /** Sobre qué: el hotel, el email invitado o «Ajustes». */
  target: z.string(),
  /** Un detalle legible (el motivo de una baja, qué ajustes cambiaron…). */
  detail: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type PlatformEvent = z.infer<typeof platformEventSchema>;

export const platformSettingsSchema = z.object({
  /** Días que vale un enlace nuevo, de hotel o de equipo. */
  invitationTtlDays: z.number().int().min(1).max(30),
  /** El nombre que ve quien recibe el correo («hostar.ia»). La dirección va en el entorno. */
  mailFromName: z.string().trim().min(2).max(60),
  /** Un párrafo propio para el correo de alta de un hotel. Vacío: solo el texto fijo. */
  inviteMessage: z.string().trim().max(1000),
  /** Un aviso para todos los paneles («mantenimiento el domingo a las 3:00»). Vacío: ninguno. */
  announcement: z.string().trim().max(280),
  /** Lo que puede gastar cada hotel en IA al mes, en céntimos de dólar. */
  aiMonthlyCents: z.number().int().min(50).max(100_000),
  /** Preguntas a la IA por persona y día (chat y mensajes al huésped). */
  aiDailyQuestions: z.number().int().min(1).max(1000),
  /** Revisiones del hotel al día. */
  aiDailyReviews: z.number().int().min(1).max(24),
});
export type PlatformSettings = z.infer<typeof platformSettingsSchema>;

// ─── Solicitudes de alta (el formulario «Pide tu alta» de la landing) ───────

/** Cuántas habitaciones tiene, por tramos: basta para saber si encaja (5 a 80). */
export const ROOM_BUCKETS = ["1-10", "11-30", "31-80", "80+"] as const;
export const roomBucketSchema = z.enum(ROOM_BUCKETS);

/**
 * Lo que manda quien pide el alta desde la web. Público: sin sesión. `nickname` es una trampa
 * para bots: el campo está oculto, una persona lo deja vacío y un bot lo rellena.
 */
export const accessRequestInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  hotelName: z.string().trim().min(2).max(120),
  email: z.email().transform((value) => value.toLowerCase()),
  rooms: roomBucketSchema,
  town: z.string().trim().min(2).max(120),
  website: z.string().trim().max(200).optional(),
  locale: z.enum(["es", "en"]),
  /** Acepta que guardemos estos datos para contactarle. Sin esto no se guarda nada. */
  consent: z.literal(true),
  nickname: z.string().max(200).optional(),
  /** El token de Cloudflare Turnstile: la prueba de que lo manda una persona. */
  captcha: z.string().max(2048).optional(),
});
export type AccessRequestInput = z.infer<typeof accessRequestInputSchema>;

export const ACCESS_REQUEST_STATUSES = ["pending", "invited", "dismissed"] as const;

/** Una solicitud, como la ve la consola. */
export const accessRequestSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  hotelName: z.string(),
  email: z.email(),
  rooms: roomBucketSchema,
  town: z.string(),
  website: z.string().nullable(),
  locale: z.enum(["es", "en"]),
  status: z.enum(ACCESS_REQUEST_STATUSES),
  createdAt: z.iso.datetime({ offset: true }),
  decidedAt: z.iso.datetime({ offset: true }).nullable(),
  /** Por qué se descartó (solo lo ve la plataforma, y quien la pidió si se le avisó). */
  dismissReason: z.string().nullable(),
  /** Se le mandó el correo de «no por ahora». */
  notified: z.boolean(),
});
export type AccessRequest = z.infer<typeof accessRequestSchema>;

/**
 * Descartar una solicitud. Con `notify`, quien la pidió recibe un correo amable, con el motivo
 * si se escribe (en su idioma lo escribe quien descarta). Sin `notify`, solo se archiva.
 */
export const dismissRequestSchema = z.object({
  reason: z.string().trim().max(1000).default(""),
  notify: z.boolean().default(false),
});
export type DismissRequestInput = z.infer<typeof dismissRequestSchema>;

/** Invitar desde una solicitud: el email y el hotel ya vienen de ella; solo falta el cargo. */
export const inviteFromRequestSchema = z.object({ jobTitle: jobTitleSchema });
export type InviteFromRequestInput = z.infer<typeof inviteFromRequestSchema>;

/**
 * Una entrada de soporte en un hotel, como la ve su dirección en Ajustes: quién entró, cuándo
 * y cuántos cambios hizo. `endedAt` null: sigue dentro.
 */
export const supportAccessSchema = z.object({
  id: z.uuid(),
  actorName: z.string(),
  startedAt: z.iso.datetime({ offset: true }),
  endedAt: z.iso.datetime({ offset: true }).nullable(),
  changes: z.number().int(),
});
export type SupportAccess = z.infer<typeof supportAccessSchema>;
