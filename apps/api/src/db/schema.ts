import {
  ACCESS_REQUEST_STATUSES,
  AI_ACTION_STATUSES,
  AI_LIMITS,
  CHANNEL_OTAS,
  CHANNEL_OUTCOMES,
  DOCUMENT_TYPES,
  type GuestInput,
  INVITATION_KINDS,
  INVITATION_TTL_DAYS,
  INVOICE_KINDS,
  JOB_TITLES,
  MEAL_PLANS,
  PENALTIES,
  PLATFORM_ACTIONS,
  RESERVATION_SOURCES,
  RESERVATION_STATUSES,
  ROLES,
  ROOM_BUCKETS,
  SEXES,
} from "@hostaria/shared";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ChannelRooms } from "../channels/channelMapping.js";

/**
 * Fase 0: hoteles, usuarios, a qué hotel pertenece cada usuario y con qué rol, y sesiones.
 * Fase 1: tipos de habitación, habitaciones, políticas de cancelación, planes de tarifa
 * y precio por día. Fase 2: reservas y el precio pactado de cada noche. Fase 3: huéspedes,
 * y quién viaja en cada reserva.
 * Fase 5: facturas. Fase 7: lo pendiente de enviar a los portales y los avisos recibidos.
 * Fase 8: el registro de lo que propone la IA y quién lo confirma.
 * Toda tabla con datos de un hotel lleva hotel_id.
 */

export const roleEnum = pgEnum("role", ROLES);
export const jobTitleEnum = pgEnum("job_title", JOB_TITLES);

export const hotels = pgTable("hotels", {
  /** Su propiedad dentro de la cuenta de Channex de hostar.ia; vacío, sin portales. */
  channexPropertyId: text().unique(),
  /** Qué es en Channex cada tipo de habitación y tarifa (ver channelMapping.ts). */
  channelRooms: jsonb().$type<ChannelRooms>().notNull().default({}),
  /** La página pública de reservas: /reservar/<slug>. */
  bookingSlug: text().unique(),
  bookingEnabled: boolean().notNull().default(false),
  city: text().notNull().default(""),
  /** Su cuenta de cobro en Stripe; `stripeReady` cuando Stripe ya le deja cobrar. */
  stripeAccountId: text(),
  stripeReady: boolean().notNull().default(false),
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  legalName: text().notNull(),
  taxId: text().notNull(),
  /** Domicilio fiscal: va en cada factura completa. Vacío hasta que dirección lo rellena. */
  address: text().notNull().default(""),
  timezone: text().notNull().default("Europe/Madrid"),
  currency: char({ length: 3 }).notNull().default("EUR"),
  /** Último número de reserva usado (R-0001, R-0002…). Puede tener huecos: no es una factura. */
  reservationSeq: integer().notNull().default(0),
  /** Cuándo dirección terminó el asistente de Bienvenida. NULL = aún configurando. */
  onboardedAt: timestamp({ withTimezone: true }),
  /**
   * Dado de baja por la plataforma. No se borra nada (las facturas se guardan años por ley):
   * su equipo deja de entrar y deja de vender. NULL = activo; se puede reactivar.
   */
  suspendedAt: timestamp({ withTimezone: true }),
  suspensionReason: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable(
  "users",
  {
    id: uuid().primaryKey().defaultRandom(),
    // Se guarda siempre en minúsculas (lo normaliza el esquema de login), así el índice único basta.
    email: text().notNull().unique(),
    /** Lo que se enseña («Ana García»): siempre nombre + apellidos, se recalcula al editarlos. */
    name: text().notNull(),
    /** Nombre y apellidos por separado: los edita cada persona en «Mi cuenta». */
    firstName: text().notNull().default(""),
    lastName: text().notNull().default(""),
    passwordHash: text().notNull(),
    /**
     * El idioma del panel de esta persona. Va en el usuario y no en el hotel: en un mismo hotel
     * recepción puede trabajar en inglés y dirección en castellano. NULL = sigue al navegador.
     */
    locale: text({ enum: ["es", "en"] }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check("users_locale_check", sql`${table.locale} in ('es', 'en')`)],
);

export const memberships = pgTable(
  "memberships",
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    role: roleEnum().notNull(),
    /** Dueño o gerente: solo quien dio de alta el hotel lo tiene. No da permisos. */
    jobTitle: jobTitleEnum(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.hotelId] }),
    // El equipo de un hotel, y el borrado en cascada al dar de baja el hotel.
    index("memberships_hotel_index").on(table.hotelId),
  ],
);

export const invitationKindEnum = pgEnum("invitation_kind", INVITATION_KINDS);

/**
 * Los enlaces de alta. Dos tipos en una tabla:
 * - «hotel»: lo manda hostar.ia; el hotel nace al usarlo (hotel_id se rellena entonces).
 * - «team»: lo manda la dirección de un hotel para sumar a alguien (hotel_id desde el principio).
 * El rol de la app no puede ni leerlos: solo la conexión propietaria, en servicios acotados.
 * Como las sesiones, se guarda el SHA-256 del token, nunca el token.
 */
export const hotelInvitations = pgTable(
  "hotel_invitations",
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: invitationKindEnum().notNull().default("hotel"),
    tokenHash: text().notNull().unique(),
    // En minúsculas, como users.email.
    email: text().notNull(),
    /** Solo en los de hotel. */
    jobTitle: jobTitleEnum(),
    /** El rol con el que entra. En los de hotel, siempre dirección. */
    role: roleEnum().notNull().default("owner"),
    hotelName: text(),
    /** Quién lo pidió y por dónde: para nosotros, no se enseña. */
    note: text(),
    /** Quién lo creó: alguien del equipo de la plataforma o la dirección del hotel. */
    invitedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    /** Cuándo se usó. Un enlace usado ya no vale. */
    usedAt: timestamp({ withTimezone: true }),
    hotelId: uuid().references(() => hotels.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // De hotel: sin usar no puede apuntar a un hotel, y lleva cargo y rol de dirección.
    // De equipo: siempre apunta a su hotel.
    check(
      "hotel_invitations_kind_check",
      sql`(${table.kind} = 'team' and ${table.hotelId} is not null) or (${table.kind} = 'hotel' and ${table.jobTitle} is not null and ${table.role} = 'owner' and (${table.usedAt} is not null or ${table.hotelId} is null))`,
    ),
    index("hotel_invitations_email_index").on(table.email),
    index("hotel_invitations_hotel_index").on(table.hotelId),
  ],
);

/**
 * El equipo de hostar.ia. Ser admin no depende de ningún hotel: es una fila aquí. Se da a mano
 * en la base (con acceso al servidor), nunca desde una pantalla ni un comando, y el rol de la
 * app no puede tocarla.
 */
export const platformAdmins = pgTable("platform_admins", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const accessRequestStatusEnum = pgEnum("access_request_status", ACCESS_REQUEST_STATUSES);
export const roomBucketEnum = pgEnum("room_bucket", ROOM_BUCKETS);

/**
 * Las solicitudes de alta de la landing («Pide tu alta»). Llegan sin sesión y no son de ningún
 * hotel: como las invitaciones, el rol de la app no puede ni leerlas. Las escribe el endpoint
 * público con la conexión propietaria, y solo la consola de la plataforma las lee.
 */
export const accessRequests = pgTable(
  "access_requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    hotelName: text().notNull(),
    email: text().notNull(),
    rooms: roomBucketEnum().notNull(),
    town: text().notNull(),
    website: text(),
    locale: text().notNull(),
    status: accessRequestStatusEnum().notNull().default("pending"),
    /** Cuándo aceptó que guardáramos los datos (RGPD: el consentimiento se puede demostrar). */
    consentAt: timestamp({ withTimezone: true }).notNull(),
    invitationId: uuid().references(() => hotelInvitations.id, { onDelete: "set null" }),
    decidedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp({ withTimezone: true }),
    dismissReason: text(),
    /** Cuándo se le avisó por correo de que no, si se le avisó. */
    notifiedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("access_requests_status_index").on(table.status, table.createdAt),
    // Una sola solicitud pendiente por email: pedirlo dos veces no llena la lista.
    uniqueIndex("access_requests_pending_email_unique")
      .on(table.email)
      .where(sql`${table.status} = 'pending'`),
  ],
);

export const platformActionEnum = pgEnum("platform_action", PLATFORM_ACTIONS);

/**
 * El registro de lo que hace el equipo de la plataforma: invitar, descartar, cambiar ajustes,
 * dar de baja… Solo se añaden filas. Guarda el nombre y el email del momento: si la cuenta se
 * borra, sigue constando quién fue. El rol de la app no puede ni leerla.
 */
export const platformEvents = pgTable(
  "platform_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    action: platformActionEnum().notNull(),
    actorId: uuid().references(() => users.id, { onDelete: "set null" }),
    actorName: text().notNull(),
    actorEmail: text().notNull(),
    target: text().notNull(),
    detail: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("platform_events_created_index").on(table.createdAt)],
);

/**
 * Cada vez que el equipo de la plataforma entra en un hotel como soporte. Es del hotel (RLS):
 * su dirección lo ve en Ajustes, sin pedir permiso pero sin que nada pase a escondidas.
 */
export const supportAccesses = pgTable(
  "support_accesses",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Copia del nombre: el acceso sigue legible aunque la cuenta cambie o desaparezca. */
    actorName: text().notNull(),
    startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp({ withTimezone: true }),
    /** Cuántos cambios hizo dentro: los detalles van en el registro de la plataforma. */
    changes: integer().notNull().default(0),
  },
  (table) => [index("support_accesses_hotel_index").on(table.hotelId, table.startedAt)],
);

/**
 * Los ajustes de la plataforma: una sola fila (id = 1). Solo lo que cambia en el día a día;
 * las claves viven en variables de entorno.
 */
export const platformSettings = pgTable(
  "platform_settings",
  {
    id: smallint().primaryKey().default(1),
    invitationTtlDays: smallint().notNull().default(INVITATION_TTL_DAYS),
    mailFromName: text().notNull().default("hostar.ia"),
    inviteMessage: text().notNull().default(""),
    announcement: text().notNull().default(""),
    /** Los límites de la IA incluida: dinero al mes por hotel (céntimos de dólar)… */
    aiMonthlyCents: integer().notNull().default(AI_LIMITS.monthlyCents),
    /** …preguntas al día por persona y revisiones al día por hotel. */
    aiDailyQuestions: smallint().notNull().default(AI_LIMITS.dailyQuestions),
    aiDailyReviews: smallint().notNull().default(AI_LIMITS.dailyReviews),
    updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("platform_settings_single_row", sql`${table.id} = 1`),
    check("platform_settings_ttl_check", sql`${table.invitationTtlDays} between 1 and 30`),
    check(
      "platform_settings_ai_check",
      sql`${table.aiMonthlyCents} > 0 and ${table.aiDailyQuestions} > 0 and ${table.aiDailyReviews} > 0`,
    ),
  ],
);

/**
 * Los textos de la web y del panel, en cada idioma. El código solo conoce las claves
 * (@hostaria/shared, TRANSLATION_KEYS); el texto se edita en la consola de la plataforma.
 * Una clave nueva llega con su texto inicial en una migración. `updatedAt` vacío: el texto no se
 * ha tocado desde que llegó. Solo la conexión propietaria la lee y la escribe.
 */
export const translations = pgTable(
  "translations",
  {
    key: text().notNull(),
    locale: text().notNull(),
    text: text().notNull(),
    updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.key, table.locale] }),
    check("translations_locale_check", sql`${table.locale} in ('es', 'en')`),
  ],
);

/** ¿Es del equipo de la plataforma? Para el SELECT de la sesión (conexión raíz). */
export const isPlatformAdmin = (userId: AnyPgColumn) =>
  sql<boolean>`exists (select 1 from ${platformAdmins} where ${platformAdmins.userId} = ${userId})`;

export const sessions = pgTable(
  "sessions",
  {
    id: uuid().primaryKey().defaultRandom(),
    // Nunca guardamos el token, solo su hash: si alguien roba la base de datos,
    // no puede usar las sesiones abiertas.
    tokenHash: text().notNull().unique(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /**
     * El hotel en el que trabaja. Null solo para el equipo de la plataforma sin hotel propio:
     * su sesión abre la consola y nada más (lo comprueban AuthService.validate y el guard).
     */
    hotelId: uuid().references(() => hotels.id, { onDelete: "cascade" }),
    /**
     * Modo soporte: un admin de la plataforma dentro de un hotel que no es suyo. Mientras esté
     * puesto, la sesión trabaja en este hotel (solo ver y configurar) y `hotelId` queda como el
     * hotel al que vuelve al salir.
     */
    supportHotelId: uuid().references(() => hotels.id, { onDelete: "set null" }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index().on(table.userId)],
);

// ─── Fase 1: inventario y tarifas ───────────────────────────────────────────

export const mealPlanEnum = pgEnum("meal_plan", MEAL_PLANS);
export const penaltyEnum = pgEnum("cancellation_penalty", PENALTIES);

/**
 * Patrón de esta fase: cada tabla tiene unique(hotel_id, id). Parece redundante (id ya es único),
 * pero permite que otras tablas apunten con una clave foránea COMPUESTA (hotel_id, x_id).
 * Así la base de datos impide que una habitación del hotel A use un tipo del hotel B,
 * aunque el código se equivoque.
 */
export const roomTypes = pgTable(
  "room_types",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    code: text().notNull(),
    name: text().notNull(),
    description: text().notNull().default(""),
    baseOccupancy: smallint().notNull(),
    maxOccupancy: smallint().notNull(),
    sortOrder: integer().notNull().default(0),
    active: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique().on(table.hotelId, table.id),
    unique().on(table.hotelId, table.code),
    check(
      "room_types_occupancy_check",
      sql`${table.baseOccupancy} >= 1 and ${table.maxOccupancy} >= ${table.baseOccupancy}`,
    ),
  ],
);

export const rooms = pgTable(
  "rooms",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    roomTypeId: uuid().notNull(),
    number: text().notNull(),
    floor: smallint(),
    active: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique().on(table.hotelId, table.id),
    unique().on(table.hotelId, table.number),
    // Permite que una reserva apunte a (hotel, tipo, habitación): así la base garantiza que
    // la habitación asignada es de ese hotel Y de ese tipo.
    unique("rooms_hotel_type_id_unique").on(table.hotelId, table.roomTypeId, table.id),
    // Sin onDelete: no se puede borrar un tipo que todavía tiene habitaciones.
    foreignKey({
      name: "rooms_room_type_fk",
      columns: [table.hotelId, table.roomTypeId],
      foreignColumns: [roomTypes.hotelId, roomTypes.id],
    }),
    index().on(table.roomTypeId),
  ],
);

export const cancellationPolicies = pgTable(
  "cancellation_policies",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    name: text().notNull(),
    // null = no reembolsable
    freeCancellationDays: smallint(),
    penalty: penaltyEnum().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique().on(table.hotelId, table.id),
    unique().on(table.hotelId, table.name),
    check(
      "cancellation_policies_days_check",
      sql`${table.freeCancellationDays} is null or ${table.freeCancellationDays} >= 0`,
    ),
  ],
);

export const ratePlans = pgTable(
  "rate_plans",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    code: text().notNull(),
    name: text().notNull(),
    mealPlan: mealPlanEnum().notNull(),
    cancellationPolicyId: uuid().notNull(),
    active: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique().on(table.hotelId, table.id),
    unique().on(table.hotelId, table.code),
    // Nombre explícito: Postgres corta los identificadores a 63 caracteres, y el nombre
    // generado tenía 79. El DatabaseErrorFilter busca los mensajes por este nombre.
    foreignKey({
      name: "rate_plans_cancellation_policy_fk",
      columns: [table.hotelId, table.cancellationPolicyId],
      foreignColumns: [cancellationPolicies.hotelId, cancellationPolicies.id],
    }),
  ],
);

/**
 * El precio de una noche para un plan y un tipo de habitación. Una fila por día:
 * es el formato con el que trabajan los channel managers (Channex) y los portales.
 */
export const dailyRates = pgTable(
  "daily_rates",
  {
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    ratePlanId: uuid().notNull(),
    roomTypeId: uuid().notNull(),
    date: date({ mode: "string" }).notNull(),
    amountCents: integer().notNull(),
    minStay: smallint().notNull().default(1),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.ratePlanId, table.roomTypeId, table.date] }),
    // Si se borra el plan o el tipo, sus precios ya no significan nada: se van con ellos.
    foreignKey({
      name: "daily_rates_rate_plan_fk",
      columns: [table.hotelId, table.ratePlanId],
      foreignColumns: [ratePlans.hotelId, ratePlans.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "daily_rates_room_type_fk",
      columns: [table.hotelId, table.roomTypeId],
      foreignColumns: [roomTypes.hotelId, roomTypes.id],
    }).onDelete("cascade"),
    index().on(table.hotelId, table.date),
    check("daily_rates_amount_check", sql`${table.amountCents} > 0`),
    check("daily_rates_min_stay_check", sql`${table.minStay} >= 1`),
  ],
);

// ─── Fase 2: reservas ───────────────────────────────────────────────────────

export const reservationStatusEnum = pgEnum("reservation_status", RESERVATION_STATUSES);
export const reservationSourceEnum = pgEnum("reservation_source", RESERVATION_SOURCES);

/**
 * Una reserva vende un TIPO de habitación para unas noches; la habitación concreta puede
 * asignarse después (room_id null). La estancia es [check_in, check_out): la noche de salida
 * no cuenta. Que dos reservas activas no compartan habitación y noche lo garantiza una
 * restricción de exclusión, escrita a mano en la migración 0004 (Drizzle no la genera).
 */
export const reservations = pgTable(
  "reservations",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    code: integer().notNull(),
    status: reservationStatusEnum().notNull().default("confirmed"),
    source: reservationSourceEnum().notNull().default("direct"),
    externalRef: text(),
    /** La última revisión del portal aplicada: una más vieja que llegue tarde se descarta. */
    externalRevision: integer(),
    roomTypeId: uuid().notNull(),
    roomId: uuid(),
    ratePlanId: uuid().notNull(),
    checkIn: date({ mode: "string" }).notNull(),
    checkOut: date({ mode: "string" }).notNull(),
    adults: smallint().notNull(),
    children: smallint().notNull().default(0),
    guestName: text().notNull(),
    guestEmail: text(),
    guestPhone: text(),
    notes: text().notNull().default(""),
    totalCents: integer().notNull(),
    // Copia de la política de cancelación al reservar: cambiarla después no altera lo pactado.
    cancellationFreeDays: smallint(),
    cancellationPenalty: penaltyEnum().notNull(),
    cancelledAt: timestamp({ withTimezone: true }),
    cancellationFeeCents: integer(),
    /** Pasados 3 años de la salida se borran el nombre, el contacto y las notas. */
    anonymizedAt: timestamp({ withTimezone: true }),
    /** El secreto del enlace de check-in online. Se crea cuando recepción pide el enlace. */
    onlineCheckinToken: text().unique(),
    /** Lo que envió el huésped, hasta que recepción lo comprueba en el check-in. */
    onlineCheckin: jsonb().$type<GuestInput[]>(),
    onlineCheckinAt: timestamp({ withTimezone: true }),
    /** El cobro en Stripe de una reserva hecha online. */
    paymentSessionId: text(),
    /** Sin pagar para entonces, la habitación se libera. */
    paymentDueAt: timestamp({ withTimezone: true }),
    paidAt: timestamp({ withTimezone: true }),
    /** Los dos únicos correos de check-in online: la invitación y un recordatorio. */
    checkinInvitedAt: timestamp({ withTimezone: true }),
    checkinRemindedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique().on(table.hotelId, table.id),
    unique("reservations_hotel_code_unique").on(table.hotelId, table.code),
    // La misma reserva de un portal no se importa dos veces (idempotencia de la fase 7).
    unique("reservations_external_ref_unique").on(table.hotelId, table.source, table.externalRef),
    foreignKey({
      name: "reservations_room_type_fk",
      columns: [table.hotelId, table.roomTypeId],
      foreignColumns: [roomTypes.hotelId, roomTypes.id],
    }),
    // Con room_id null, Postgres no comprueba esta clave (MATCH SIMPLE): una reserva sin
    // habitación es válida. Con room_id, la habitación debe ser del hotel y del tipo vendido.
    foreignKey({
      name: "reservations_room_fk",
      columns: [table.hotelId, table.roomTypeId, table.roomId],
      foreignColumns: [rooms.hotelId, rooms.roomTypeId, rooms.id],
    }),
    foreignKey({
      name: "reservations_rate_plan_fk",
      columns: [table.hotelId, table.ratePlanId],
      foreignColumns: [ratePlans.hotelId, ratePlans.id],
    }),
    index("reservations_type_stay_index").on(table.roomTypeId, table.checkIn, table.checkOut),
    index("reservations_hotel_stay_index").on(table.hotelId, table.checkIn, table.checkOut),
    check("reservations_stay_check", sql`${table.checkOut} > ${table.checkIn}`),
    check("reservations_guests_check", sql`${table.adults} >= 1 and ${table.children} >= 0`),
    check("reservations_total_check", sql`${table.totalCents} >= 0`),
    check(
      "reservations_cancelled_check",
      sql`(${table.status} = 'cancelled') = (${table.cancelledAt} is not null)`,
    ),
  ],
);

/**
 * El precio pactado de cada noche. Se copia al reservar: si mañana el hotel sube la tarifa,
 * las reservas que ya existen mantienen su precio.
 */
export const reservationNights = pgTable(
  "reservation_nights",
  {
    reservationId: uuid()
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    date: date({ mode: "string" }).notNull(),
    amountCents: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.reservationId, table.date] }),
    check("reservation_nights_amount_check", sql`${table.amountCents} >= 0`),
  ],
);

// ─── Fase 3 ──────────────────────────────────────────────────────────────────────────

export const documentTypeEnum = pgEnum("document_type", DOCUMENT_TYPES);
export const sexEnum = pgEnum("sex", SEXES);

/**
 * Una persona que se ha alojado en el hotel. Es del hotel, no de la reserva: si vuelve, ya
 * está. Solo los campos que pide el parte de viajeros.
 */

export const guests = pgTable(
  "guests",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id),
    firstName: text().notNull(),
    lastName1: text().notNull(),
    lastName2: text(),
    // Los datos del parte de viajeros llegan en el check-in. Antes, la ficha puede existir con
    // solo nombre y contacto (la crea una reserva importada): se completa al llegar.
    birthDate: date({ mode: "string" }),
    sex: sexEnum(),
    nationality: char({ length: 3 }),
    documentType: documentTypeEnum(),
    documentNumber: text(),
    documentSupport: text(),
    email: text(),
    phone: text(),
    address: text(),
    city: text(),
    postalCode: text(),
    country: char({ length: 3 }),
    /** Pasados 3 años de su última salida se borran sus datos personales (ver `retention.ts`). */
    anonymizedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique().on(table.hotelId, table.id),
    // La misma persona no se duplica: su documento la identifica dentro del hotel. Un menor
    // sin documento (null) no choca con nadie: en un UNIQUE, null no es igual a null.
    unique("guests_document_unique").on(table.hotelId, table.documentType, table.documentNumber),
    index("guests_hotel_name_index").on(table.hotelId, table.lastName1, table.firstName),
    check(
      "guests_document_check",
      sql`(${table.documentType} is null) = (${table.documentNumber} is null)`,
    ),
  ],
);

/** Quién viaja en cada reserva, en orden; el primero es el titular. */
export const reservationGuests = pgTable(
  "reservation_guests",
  {
    hotelId: uuid().notNull(),
    reservationId: uuid().notNull(),
    guestId: uuid().notNull(),
    position: smallint().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.reservationId, table.guestId] }),
    unique("reservation_guests_position_unique").on(table.reservationId, table.position),
    foreignKey({
      name: "reservation_guests_reservation_fk",
      columns: [table.hotelId, table.reservationId],
      foreignColumns: [reservations.hotelId, reservations.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "reservation_guests_guest_fk",
      columns: [table.hotelId, table.guestId],
      foreignColumns: [guests.hotelId, guests.id],
    }),
    index("reservation_guests_guest_index").on(table.guestId),
  ],
);

/** Terminó el asistente de Bienvenida (ver hotels.onboardedAt). */
export const hotelOnboarded = sql<boolean>`${hotels.onboardedAt} is not null`;

export const invoiceKindEnum = pgEnum("invoice_kind", INVOICE_KINDS);

/**
 * El último número usado de cada serie y año. Se incrementa en la misma transacción que crea
 * la factura (INSERT … ON CONFLICT DO UPDATE … RETURNING): la fila queda bloqueada hasta el
 * commit y un rollback deshace el incremento. Así no hay huecos ni números repetidos.
 */
export const invoiceCounters = pgTable(
  "invoice_counters",
  {
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id),
    series: char({ length: 1 }).notNull(),
    year: smallint().notNull(),
    lastNumber: integer().notNull(),
  },
  (table) => [primaryKey({ columns: [table.hotelId, table.series, table.year] })],
);

/**
 * Una factura emitida. Inmutable: el rol de la aplicación no puede hacer UPDATE ni DELETE
 * (ver la migración). Copia emisor y destinatario al emitirla: es una foto fija.
 */
export const invoices = pgTable(
  "invoices",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid().notNull(),
    reservationId: uuid().notNull(),
    kind: invoiceKindEnum().notNull(),
    series: char({ length: 1 }).notNull(),
    year: smallint().notNull(),
    number: integer().notNull(),
    issueDate: date({ mode: "string" }).notNull(),
    issuerName: text().notNull(),
    issuerTaxId: text().notNull(),
    issuerAddress: text().notNull(),
    recipientName: text(),
    recipientTaxId: text(),
    recipientAddress: text(),
    recipientCountry: char({ length: 2 }),
    baseCents: integer().notNull(),
    taxCents: integer().notNull(),
    totalCents: integer().notNull(),
    currency: char({ length: 3 }).notNull(),
    rectifies: uuid(),
    reason: text(),
    createdBy: uuid().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique().on(table.hotelId, table.id),
    unique("invoices_number_unique").on(table.hotelId, table.series, table.year, table.number),
    // Una factura se rectifica una vez: la rectificativa la anula entera.
    unique("invoices_rectifies_unique").on(table.hotelId, table.rectifies),
    foreignKey({
      name: "invoices_reservation_fk",
      columns: [table.hotelId, table.reservationId],
      foreignColumns: [reservations.hotelId, reservations.id],
    }),
    foreignKey({
      name: "invoices_rectifies_fk",
      columns: [table.hotelId, table.rectifies],
      foreignColumns: [table.hotelId, table.id],
    }),
    index("invoices_reservation_index").on(table.reservationId),
    index("invoices_issue_date_index").on(table.hotelId, table.issueDate),
    check("invoices_number_check", sql`${table.number} > 0`),
    check(
      "invoices_total_check",
      sql`${table.baseCents} + ${table.taxCents} = ${table.totalCents}`,
    ),
    check(
      "invoices_rectifies_check",
      sql`(${table.kind} = 'rectifying') = (${table.rectifies} is not null and ${table.reason} is not null)`,
    ),
    check("invoices_sign_check", sql`(${table.kind} = 'rectifying') = (${table.totalCents} < 0)`),
    check(
      "invoices_complete_check",
      sql`${table.kind} <> 'complete' or (${table.recipientName} is not null and ${table.recipientTaxId} is not null and ${table.recipientAddress} is not null)`,
    ),
  ],
);

export const invoiceLines = pgTable(
  "invoice_lines",
  {
    hotelId: uuid().notNull(),
    invoiceId: uuid().notNull(),
    position: smallint().notNull(),
    description: text().notNull(),
    quantity: integer().notNull(),
    unitCents: integer().notNull(),
    totalCents: integer().notNull(),
    /** Tipo de IVA en puntos básicos: 1000 = 10,00 %. */
    taxRateBp: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.invoiceId, table.position] }),
    foreignKey({
      name: "invoice_lines_invoice_fk",
      columns: [table.hotelId, table.invoiceId],
      foreignColumns: [invoices.hotelId, invoices.id],
    }),
    check("invoice_lines_rate_check", sql`${table.taxRateBp} between 0 and 10000`),
  ],
);

// ─── Fase 7 · Portales (Channex) ─────────────────────────────────────────────

export const channelUpdateStatusEnum = pgEnum("channel_update_status", [
  "pending",
  "sent",
  "failed",
]);

/**
 * El outbox hacia los portales: un tramo de noches de un tipo de habitación cuya
 * disponibilidad o precio ha cambiado. Se apunta en la misma transacción que el cambio. El
 * worker no envía lo que dice la fila, sino el estado de ese tramo en el momento de enviarlo.
 */
export const channelUpdates = pgTable(
  "channel_updates",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    roomTypeId: uuid().notNull(),
    dateFrom: date({ mode: "string" }).notNull(),
    /** Exclusivo, como el check-out: la última noche es la anterior. */
    dateTo: date({ mode: "string" }).notNull(),
    status: channelUpdateStatusEnum().notNull().default("pending"),
    attempts: smallint().notNull().default(0),
    lastError: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: "channel_updates_room_type_fk",
      columns: [table.hotelId, table.roomTypeId],
      foreignColumns: [roomTypes.hotelId, roomTypes.id],
    }).onDelete("cascade"),
    index("channel_updates_hotel_status_index").on(table.hotelId, table.status),
    check("channel_updates_range_check", sql`${table.dateTo} > ${table.dateFrom}`),
  ],
);

export const channelOtaEnum = pgEnum("channel_ota", CHANNEL_OTAS);
export const channelOutcomeEnum = pgEnum("channel_outcome", CHANNEL_OUTCOMES);
export const channelViaEnum = pgEnum("channel_via", ["webhook", "reconcile"]);

/**
 * Cada revisión de una reserva de portal ya procesada. La clave primaria es el id de la
 * revisión en Channex: el mismo aviso dos veces choca con ella y no se aplica de nuevo.
 */
export const channelEvents = pgTable(
  "channel_events",
  {
    id: text().primaryKey(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    ota: channelOtaEnum().notNull(),
    otaReservationId: text().notNull(),
    revision: integer().notNull(),
    outcome: channelOutcomeEnum().notNull(),
    overbooked: boolean().notNull().default(false),
    via: channelViaEnum().notNull(),
    detail: text(),
    reservationId: uuid(),
    guestName: text().notNull(),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("channel_events_hotel_received_index").on(table.hotelId, table.receivedAt),
    // Cada aviso busca la última revisión de SU reserva: sin esto, recorrería todos los avisos
    // del hotel (auditoría del 22-12-2026).
    index("channel_events_booking_index").on(
      table.hotelId,
      table.ota,
      table.otaReservationId,
      table.revision,
    ),
  ],
);

/** Cada pasada de la reconciliación: cuándo, qué trajo y cuánto reenvió. */
export const channelReconciliations = pgTable(
  "channel_reconciliations",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    fetched: integer().notNull(),
    applied: integer().notNull(),
    pushedDays: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("channel_reconciliations_hotel_index").on(table.hotelId, table.createdAt)],
);

// ─── Fase 8 · IA ─────────────────────────────────────────────────────────────

export const aiActionStatusEnum = pgEnum("ai_action_status", AI_ACTION_STATUSES);

/**
 * Lo que la IA propuso, quién lo pidió, quién lo confirmó o descartó y qué pasó. Es el
 * registro de auditoría de la IA: la app no puede borrar filas.
 */
export const aiActions = pgTable(
  "ai_actions",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    prompt: text().notNull(),
    reply: text().notNull(),
    status: aiActionStatusEnum().notNull().default("proposed"),
    /** Cada llamada propuesta: herramienta, entrada, ids resueltos y su resumen legible. */
    calls: jsonb().notNull(),
    error: text(),
    decidedBy: uuid().references(() => users.id),
    decidedAt: timestamp({ withTimezone: true }),
    /** Si la propuso una revisión del hotel (sugerencias de la IA), cuál. */
    reviewId: uuid(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    index("ai_actions_hotel_created_index").on(table.hotelId, table.createdAt),
    // Decidida (confirmada, descartada o fallida) ⇔ sabemos quién y cuándo.
    check(
      "ai_actions_decided_check",
      sql`(${table.status} in ('proposed', 'expired')) = (${table.decidedAt} is null)`,
    ),
  ],
);

/**
 * El chat de hostar.ia: una conversación por persona y hotel. Lo que se pidió y lo que
 * contestó la IA; si propuso un cambio, apunta a su `ai_actions`, que sigue siendo el registro
 * de lo que se confirmó.
 */
export const aiMessages = pgTable(
  "ai_messages",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text({ enum: ["user", "assistant"] }).notNull(),
    text: text().notNull(),
    actionId: uuid().references(() => aiActions.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("ai_messages_thread_index").on(table.hotelId, table.userId, table.createdAt),
    check("ai_messages_role_check", sql`${table.role} in ('user', 'assistant')`),
  ],
);

/**
 * Cada revisión del hotel que hace la IA: con qué datos (su huella) y qué mejoras propuso. Cada
 * mejora es una propuesta normal en `ai_actions` (con `review_id`), que se confirma con un clic.
 */
export const aiReviews = pgTable(
  "ai_reviews",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    /** Resumen de los datos que vio: si no cambian, no se vuelve a gastar en otra revisión. */
    fingerprint: text().notNull(),
    summary: text().notNull(),
    /** En orden: título, por qué y la propuesta. */
    suggestions: jsonb().$type<{ actionId: string; title: string; why: string }[]>().notNull(),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("ai_reviews_hotel_index").on(table.hotelId, table.createdAt)],
);

export const AI_USAGE_KINDS = ["chat", "draft", "review", "import"] as const;

/**
 * Cada uso de la IA y lo que le costó a hostar.ia, en millonésimas de dólar. De aquí salen los
 * límites y el gasto por hotel de la consola. No guarda qué se preguntó.
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid().primaryKey().defaultRandom(),
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    kind: text({ enum: AI_USAGE_KINDS }).notNull(),
    costMicros: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("ai_usage_hotel_index").on(table.hotelId, table.createdAt),
    check("ai_usage_kind_check", sql`${table.kind} in ('chat', 'draft', 'review', 'import')`),
    check("ai_usage_cost_check", sql`${table.costMicros} >= 0`),
  ],
);

/**
 * Respuestas del chat que se pueden repetir mientras nada cambie en el hotel (ver
 * `ai/aiAnswerCache.ts`). La clave es un resumen de la pregunta y de los datos; duran una hora.
 */
export const aiAnswers = pgTable(
  "ai_answers",
  {
    hotelId: uuid()
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    key: text().notNull(),
    reply: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.hotelId, table.key] })],
);
