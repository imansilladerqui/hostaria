import { z } from "zod";
import { isoDateSchema } from "./dates.js";
import { RESERVATION_SOURCES } from "./reservations.js";

/** El modelo de hostar.ia, el mismo para todos los hoteles: va incluido en la cuota. */
export const AI_MODEL = "claude-haiku-5-5";

/** Los límites de partida de la IA incluida. Se cambian en Plataforma → Ajustes. */
export const AI_LIMITS = {
  /** Por hotel y mes, en céntimos de dólar (Anthropic cobra en dólares). */
  monthlyCents: 300,
  /** Por persona y día: preguntas en el chat y mensajes redactados. */
  dailyQuestions: 40,
  /** Por hotel y día. */
  dailyReviews: 2,
} as const;

/**
 * La IA del hotel. Propone con un catálogo cerrado de herramientas, cada una es una
 * acción que ya existe en la API, y nada se ejecuta hasta que una persona confirma.
 */

const reservationCode = z
  .string()
  .trim()
  .regex(/^R-\d{4,}$/i, "Un código de reserva: R-0387")
  .transform((code) => code.toUpperCase());
const roomNumber = z.string().trim().min(1).max(10);
const roomTypeCode = z
  .string()
  .trim()
  .min(1)
  .max(10)
  .transform((code) => code.toUpperCase());

/**
 * Las herramientas. Hablan como recepción (códigos, no UUID): la API las resuelve dentro del
 * hotel, y un código que no existe hace fallar la propuesta, no la acción.
 */
export const AI_TOOLS = {
  assign_room: {
    description: "Asigna una habitación concreta a una reserva (mismo tipo, mismas fechas).",
    input: z.object({ reservation: reservationCode, room: roomNumber }),
  },
  move_reservation: {
    description: "Cambia la llegada y/o la salida de una reserva. Recalcula el precio.",
    input: z.object({
      reservation: reservationCode,
      checkIn: isoDateSchema.optional(),
      checkOut: isoDateSchema.optional(),
    }),
  },
  cancel_reservation: {
    description: "Cancela una reserva confirmada aplicando su política de cancelación.",
    input: z.object({ reservation: reservationCode }),
  },
  set_price: {
    description:
      "Fija el precio por noche de un tipo de habitación en un plan, entre dos fechas incluidas.",
    input: z.object({
      roomType: roomTypeCode,
      /** Código del plan. Sin él, el plan principal del hotel. */
      ratePlan: roomTypeCode.optional(),
      from: isoDateSchema,
      to: isoDateSchema,
      amountCents: z.number().int().positive().max(10_000_000),
    }),
  },
} as const;

/**
 * La IA es un usuario más: además de los atajos de arriba, puede usar cualquier operación de la
 * API, las mismas que usan las pantallas. El catálogo sale del contrato OpenAPI, así que una
 * pantalla nueva es también una herramienta nueva. Leer se hace al momento; cambiar algo es
 * siempre una propuesta que la persona confirma dos veces.
 */
export const AI_API_TOOLS = {
  list_operations: {
    description:
      "Las operaciones del sistema, por grupos. Sin «area» devuelve los grupos y qué tiene cada uno; con «area» (por ejemplo «Facturas»), las operaciones de ese grupo (id, qué hace, si cambia datos).",
    input: z.object({ area: z.string().trim().max(40).optional() }),
  },
  describe_operation: {
    description: "Los parámetros y el cuerpo que pide una operación, en JSON Schema.",
    input: z.object({ operation: z.string().trim().min(5).max(120) }),
  },
  read: {
    description:
      "Ejecuta una operación de lectura (GET) con la sesión de esta persona y devuelve los datos.",
    input: z.object({
      operation: z.string().trim().min(5).max(120),
      params: z.record(z.string(), z.string()).optional(),
      query: z.record(z.string(), z.unknown()).optional(),
    }),
  },
  propose_operation: {
    description:
      "Propone una operación que cambia datos. No se ejecuta: la persona la confirma dos veces. En los parámetros de ruta puedes usar el código de reserva (R-0412) en lugar del id. Nunca pongas claves ni contraseñas: las escribe la persona al confirmar.",
    input: z.object({
      operation: z.string().trim().min(5).max(120),
      params: z.record(z.string(), z.string()).optional(),
      query: z.record(z.string(), z.unknown()).optional(),
      body: z.unknown().optional(),
    }),
  },
} as const;
export type AiApiToolName = keyof typeof AI_API_TOOLS;
export type ProposeOperationInput = z.infer<typeof AI_API_TOOLS.propose_operation.input>;

export type AiToolName = keyof typeof AI_TOOLS;
export const AI_TOOL_NAMES = Object.keys(AI_TOOLS) as AiToolName[];
export type AiToolInput<T extends AiToolName> = z.infer<(typeof AI_TOOLS)[T]["input"]>;
export type AiToolCall = { [T in AiToolName]: { tool: T; input: AiToolInput<T> } }[AiToolName];

/** Valida una llamada que propone el modelo: herramienta conocida y entrada correcta. */
export const parseToolCall = (raw: { tool: string; input: unknown }): AiToolCall | null => {
  if (!(raw.tool in AI_TOOLS)) return null;
  const tool = raw.tool as AiToolName;
  const parsed = AI_TOOLS[tool].input.safeParse(raw.input);
  return parsed.success ? ({ tool, input: parsed.data } as AiToolCall) : null;
};

/** Lo que recibe un modelo real: nombre, descripción y JSON Schema de cada herramienta. */
export const aiToolDefinitions = () => [
  ...AI_TOOL_NAMES.map((name) => ({
    name,
    description: AI_TOOLS[name].description,
    inputSchema: z.toJSONSchema(AI_TOOLS[name].input, { io: "input" }),
  })),
  ...(Object.keys(AI_API_TOOLS) as AiApiToolName[]).map((name) => ({
    name,
    description: AI_API_TOOLS[name].description,
    inputSchema: z.toJSONSchema(AI_API_TOOLS[name].input, { io: "input" }),
  })),
];

export const AI_ACTION_STATUSES = [
  "proposed",
  "executed",
  "rejected",
  "failed",
  "expired",
] as const;
export const aiActionStatusSchema = z.enum(AI_ACTION_STATUSES);
export type AiActionStatus = z.infer<typeof aiActionStatusSchema>;

export const aiActionSchema = z.object({
  id: z.uuid(),
  status: aiActionStatusSchema,
  prompt: z.string(),
  /** Lo que contesta la IA, en una frase. */
  reply: z.string(),
  /**
   * Cada acción propuesta, ya resuelta y explicada para quien la confirma. `secrets`: los campos
   * (una clave, una contraseña) que la persona escribe al confirmar; nunca pasan por la IA.
   */
  calls: z.array(
    z.object({
      tool: z.string(),
      summary: z.string(),
      secrets: z.array(z.string()).default([]),
      /** Grave (cancelar, borrar, dinero, equipo, claves): pide un «¿seguro?» además del clic. */
      grave: z.boolean().default(false),
    }),
  ),
  error: z.string().nullable(),
  createdBy: z.string(),
  decidedBy: z.string().nullable(),
  createdAt: z.string(),
  expiresAt: z.string(),
});
export type AiAction = z.infer<typeof aiActionSchema>;

/** Confirmar: los secretos que pide la propuesta, escritos por la persona, no por la IA. */
export const aiConfirmSchema = z.preprocess(
  (value) => value ?? {},
  z.object({ secrets: z.record(z.string(), z.string().min(1).max(500)).default({}) }),
);
export type AiConfirmInput = z.infer<typeof aiConfirmSchema>;

// ─── El chat de hostar.ia ───────────────────────────────────────────────────

/** Lo que escribe la persona en el chat: una pregunta o un cambio que quiere. */
export const aiChatRequestSchema = z.object({ text: z.string().trim().min(1).max(1000) });
export type AiChatRequest = z.infer<typeof aiChatRequestSchema>;

/**
 * Un mensaje de la conversación. Cada persona tiene la suya en su hotel. Si la IA propuso un
 * cambio, va en `action`, para confirmarlo o descartarlo ahí mismo.
 */
export const aiChatMessageSchema = z.object({
  id: z.uuid(),
  role: z.enum(["user", "assistant"]),
  text: z.string(),
  action: aiActionSchema.nullable(),
  createdAt: z.string(),
});
export type AiChatMessage = z.infer<typeof aiChatMessageSchema>;

/** Mensajes anteriores que acompañan a cada pregunta: la IA no recuerda nada por sí sola. */
export const AI_CHAT_HISTORY = 20;

/** Minutos que vale una propuesta: el planning cambia, y lo propuesto puede dejar de tener sentido. */
export const AI_PROPOSAL_TTL_MINUTES = 10;

// ─── Mensajes al huésped ─────────────────────────────────────────────────────

export const DRAFT_PURPOSES = ["welcome", "pre_arrival", "thanks"] as const;
export const draftPurposeSchema = z.enum(DRAFT_PURPOSES);
export type DraftPurpose = z.infer<typeof draftPurposeSchema>;

export const draftRequestSchema = z.object({
  purpose: draftPurposeSchema,
  language: z.enum(["es", "en"]).default("es"),
});
export type DraftRequest = z.infer<typeof draftRequestSchema>;

export const messageDraftSchema = z.object({ subject: z.string(), body: z.string() });
export type MessageDraft = z.infer<typeof messageDraftSchema>;

// ─── Importar reservas ───────────────────────────────────────────────────────

/** Los campos de una reserva que se pueden traer del Excel del programa anterior. */
export const IMPORT_FIELDS = [
  "guestName",
  "checkIn",
  "checkOut",
  "roomType",
  /** El número de la habitación asignada, si el programa la exporta. */
  "roomNumber",
  "adults",
  "children",
  "totalCents",
  "guestEmail",
  "guestPhone",
  "source",
  /** Confirmada, cancelada, no-show… Las canceladas no se importan. */
  "status",
  "reference",
  "notes",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
export const REQUIRED_IMPORT_FIELDS: ImportField[] = [
  "guestName",
  "checkIn",
  "checkOut",
  "roomType",
  "totalCents",
];
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
/** Varios archivos a la vez (reservas, huéspedes, habitaciones…), con un tope para todos. */
export const IMPORT_MAX_FILES = 10;
export const IMPORT_MAX_TOTAL_BYTES = 20 * 1024 * 1024;

/**
 * Lo que se puede sacar de una pestaña de huéspedes (otro archivo del mismo PMS): se junta con
 * su reserva por el localizador, el email o el nombre.
 */
export const GUEST_IMPORT_FIELDS = [
  "reference",
  "guestName",
  "firstName",
  "lastName",
  "email",
  "phone",
  "documentType",
  "documentNumber",
  "nationality",
  "birthDate",
  "sex",
  "address",
  "city",
  "postalCode",
  "country",
] as const;
export type GuestImportField = (typeof GUEST_IMPORT_FIELDS)[number];

/** Y de una pestaña de habitaciones: su número, de qué tipo es y en qué planta está. */
export const ROOM_IMPORT_FIELDS = ["number", "roomType", "floor"] as const;
export type RoomImportField = (typeof ROOM_IMPORT_FIELDS)[number];

/** Los datos del titular que llegan de la pestaña de huéspedes. Todo opcional. */
export const importGuestSchema = z.object({
  email: z.email().nullable(),
  phone: z.string().max(40).nullable(),
  documentType: z.enum(["dni", "nie", "passport", "other"]).nullable(),
  documentNumber: z.string().max(20).nullable(),
  nationality: z.string().length(3).nullable(),
  birthDate: isoDateSchema.nullable(),
  sex: z.enum(["female", "male", "other"]).nullable(),
  address: z.string().max(160).nullable(),
  city: z.string().max(80).nullable(),
  postalCode: z.string().max(12).nullable(),
  country: z.string().length(3).nullable(),
});
export type ImportGuest = z.infer<typeof importGuestSchema>;
export const IMPORT_MAX_ROWS = 2_000;

/** Una fila ya convertida y validada: lo que se manda para importar de verdad. */
export const importRowSchema = z.object({
  line: z.number().int().min(1),
  guestName: z.string().trim().min(2).max(120),
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  roomTypeId: z.uuid(),
  roomTypeCode: z.string(),
  /** La habitación que tenía asignada en el programa anterior. */
  roomNumber: z.string().max(20).nullable().optional(),
  /** Lo que se sabe del titular por la pestaña de huéspedes, si la había. */
  guest: importGuestSchema.nullable().optional(),
  adults: z.number().int().min(1).max(12),
  children: z.number().int().min(0).max(12),
  totalCents: z.number().int().positive(),
  guestEmail: z.email().nullable(),
  guestPhone: z.string().min(6).max(40).nullable(),
  source: z.enum(RESERVATION_SOURCES),
  /** Referencia única de la fila: el localizador del programa anterior o una huella de la fila. */
  reference: z.string().min(1).max(64),
  notes: z.string().max(2000),
});
export type ImportRow = z.infer<typeof importRowSchema>;

export const importPreviewSchema = z.object({
  /** De qué archivo y pestaña salen las reservas: la IA la elige entre todas. */
  sheet: z.object({ file: z.string(), name: z.string(), headerLine: z.number().int() }),
  /** Las pestañas que no son de reservas (filtros, totales, categorías): se ven, no se importan. */
  otherSheets: z.array(z.string()),
  /** La pestaña de huéspedes, si había, y a cuántas reservas se les juntó su titular. */
  guestsSheet: z
    .object({ file: z.string(), name: z.string(), matched: z.number().int() })
    .nullable(),
  /** La pestaña de habitaciones, si había, y cuántas trae. */
  roomsSheet: z.object({ file: z.string(), name: z.string(), rooms: z.number().int() }).nullable(),
  /** Qué columna del Excel va a cada campo (null: ninguna). Lo decide la IA. */
  mapping: z.record(z.enum(IMPORT_FIELDS), z.string().nullable()),
  headers: z.array(z.string()),
  rows: z.array(importRowSchema),
  /**
   * Los tipos de habitación que trae el Excel. Los que aún no existen (known: false) se crean
   * antes de importar, con el mini formulario: cuántas habitaciones y a qué precio.
   */
  roomTypes: z.array(
    z.object({
      name: z.string(),
      known: z.boolean(),
      reservations: z.number().int(),
      maxGuests: z.number().int(),
      /** Los números de habitación que trae para ese tipo: las habitaciones de partida. */
      roomNumbers: z.array(z.string()),
    }),
  ),
  /** Filas que se dejan fuera a propósito: reservas canceladas y filas de totales. */
  ignored: z.object({ cancelled: z.number().int(), totals: z.number().int() }),
  /** Las filas que no se pueden importar y por qué, para corregirlas en el Excel. */
  rejected: z.array(z.object({ line: z.number().int(), problems: z.array(z.string()) })),
});
export type ImportPreview = z.infer<typeof importPreviewSchema>;

export const importReservationsSchema = z.object({
  rows: z.array(importRowSchema).min(1).max(IMPORT_MAX_ROWS),
});
export type ImportReservationsInput = z.infer<typeof importReservationsSchema>;

export const importResultSchema = z.object({
  created: z.number().int(),
  /** Ya importadas antes (misma referencia): no se duplican. */
  skipped: z.number().int(),
  overbooked: z.array(z.object({ line: z.number().int(), code: z.string() })),
  failed: z.array(z.object({ line: z.number().int(), problem: z.string() })),
});
export type ImportResult = z.infer<typeof importResultSchema>;

/**
 * Reimportar y revisar: la exportación del programa anterior comparada con lo que ya hay en
 * hostar.ia. Qué falta (se crea), qué no coincide (se corrige si el hotel lo elige), qué
 * está cancelado en el archivo y aquí sigue vivo, y qué hay aquí que el archivo no trae.
 */
export const IMPORT_CHECK_FIELDS = [
  "checkIn",
  "checkOut",
  "roomType",
  "totalCents",
  "adults",
  "children",
  "guestName",
] as const;
export type ImportCheckField = (typeof IMPORT_CHECK_FIELDS)[number];

const checkedReservationSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  reference: z.string().nullable(),
  guestName: z.string(),
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
});

export const importCheckSchema = z.object({
  preview: importPreviewSchema,
  rooms: z.object({
    /** Habitaciones que trae el archivo y aquí no existen (de un tipo que sí existe). */
    missing: z.array(z.object({ number: z.string(), roomTypeId: z.uuid(), type: z.string() })),
    /** Existen, pero aquí son de otro tipo: se avisa, no se cambia. */
    otherType: z.array(z.object({ number: z.string(), file: z.string(), system: z.string() })),
  }),
  reservations: z.object({
    /** Filas que aquí no existen: se crean. */
    created: z.number().int(),
    /** Ya existen y coinciden. */
    same: z.number().int(),
    changed: z.array(
      checkedReservationSchema.extend({
        changes: z.array(
          z.object({
            field: z.enum(IMPORT_CHECK_FIELDS),
            system: z.string(),
            file: z.string(),
          }),
        ),
      }),
    ),
    /** Canceladas en el archivo, vivas aquí. */
    cancelled: z.array(checkedReservationSchema),
    /** Aquí, en las fechas del archivo, y el archivo no las trae. */
    notInFile: z.array(checkedReservationSchema),
    /** Ya existen, y reimportar les da lo que les faltaba. */
    withoutRoom: z.number().int(),
    withoutGuest: z.number().int(),
  }),
});
export type ImportCheck = z.infer<typeof importCheckSchema>;

/** Lo que el hotel confirma tras revisar: las filas, y qué corregir, cancelar y crear. */
export const applyImportSchema = z.object({
  rows: z.array(importRowSchema).max(IMPORT_MAX_ROWS),
  update: z.array(z.uuid()).max(IMPORT_MAX_ROWS),
  cancel: z.array(z.uuid()).max(IMPORT_MAX_ROWS),
  createRooms: z
    .array(z.object({ number: z.string().trim().min(1).max(20), roomTypeId: z.uuid() }))
    .max(500),
});
export type ApplyImportInput = z.infer<typeof applyImportSchema>;

export const applyImportResultSchema = z.object({
  roomsCreated: z.number().int(),
  updated: z.number().int(),
  cancelled: z.number().int(),
  import: importResultSchema,
  failed: z.array(z.object({ code: z.string(), problem: z.string() })),
});
export type ApplyImportResult = z.infer<typeof applyImportResultSchema>;

// ─── La revisión de hostar.ia: sugerencias que piensa la IA ──────────────────────

/** Como mucho, cuántas mejoras propone cada revisión. */
export const AI_REVIEW_MAX_SUGGESTIONS = 5;
/** Una revisión automática no se repite antes de este tiempo, aunque cambien los datos. */
export const AI_REVIEW_MIN_MINUTES = 60;
/** Lo que propone una revisión vale un día; la siguiente revisión lo sustituye. */
export const AI_REVIEW_TTL_HOURS = 24;

export const aiReviewRequestSchema = z.object({ force: z.boolean().default(false) });
export type AiReviewRequest = z.infer<typeof aiReviewRequestSchema>;

/** Una mejora: qué es, por qué y la propuesta lista para confirmar (o ya decidida). */
export const aiSuggestionSchema = z.object({
  title: z.string(),
  why: z.string(),
  action: aiActionSchema,
  /** Si quien mira puede confirmarla (los precios, solo dirección). */
  canConfirm: z.boolean(),
});
export type AiSuggestion = z.infer<typeof aiSuggestionSchema>;

/**
 * La última revisión del hotel. `due`: los datos cambiaron desde entonces y ya pasó el tiempo
 * mínimo, así que conviene revisar otra vez (la web lo pide sola al abrir hostar.ia).
 */
export const aiReviewStateSchema = z.object({
  review: z
    .object({
      id: z.uuid(),
      createdAt: z.string(),
      summary: z.string(),
      suggestions: z.array(aiSuggestionSchema),
    })
    .nullable(),
  due: z.boolean(),
  /** La IA está revisando ahora: la web vuelve a preguntar hasta que acabe. */
  running: z.boolean(),
  /** Por qué falló la última revisión, si falló. Se borra al volver a revisar. */
  failed: z.string().nullable(),
});
export type AiReviewState = z.infer<typeof aiReviewStateSchema>;
