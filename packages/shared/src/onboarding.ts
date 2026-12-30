import { z } from "zod";
import { amountCentsSchema } from "./rates.js";
import { roleSchema } from "./roles.js";
import { taxIdSchema } from "./taxId.js";

/**
 * Alta de un hotel nuevo, por invitación.
 * hostar.ia crea un enlace de un solo uso para un email; quien lo abre crea su cuenta y su
 * hotel, y entra como dirección. Después, la «Bienvenida» le guía hasta poder operar: conecta
 * su IA, y la IA lee sus reservas actuales del Excel o CSV de su programa anterior.
 */

/**
 * El cargo de quien da de alta el hotel. Los dos entran con el rol de dirección (owner): el
 * cargo no da permisos, sirve para saber con quién hablamos (y para el contrato de datos).
 */
export const JOB_TITLES = ["owner", "manager"] as const;
export const jobTitleSchema = z.enum(JOB_TITLES);
export type JobTitle = z.infer<typeof jobTitleSchema>;

/**
 * Días que vale un enlace por defecto. El plazo real lo decide la plataforma en sus ajustes
 * (entre 1 y 30); este es el valor de partida.
 */
export const INVITATION_TTL_DAYS = 7;

/**
 * Dos tipos de enlace en la misma tabla: «hotel» crea un hotel nuevo (lo manda hostar.ia) y
 * «team» suma a alguien a un hotel que ya existe (lo manda la dirección del hotel).
 */
export const INVITATION_KINDS = ["hotel", "team"] as const;
export const invitationKindSchema = z.enum(INVITATION_KINDS);
export type InvitationKind = z.infer<typeof invitationKindSchema>;

/** El token del enlace: 32 bytes aleatorios en base64url (43 caracteres). */
export const invitationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/** Lo que ve quien abre el enlace, antes de darse de alta. */
export const invitationSchema = z.object({
  kind: invitationKindSchema,
  email: z.email(),
  /** Solo en los de hotel: dueño o gerente. */
  jobTitle: jobTitleSchema.nullable(),
  /** El rol con el que entra: dirección en los de hotel; el que eligió la dirección en los de equipo. */
  role: roleSchema,
  /**
   * De hotel: el nombre que nos dijo al pedir el alta (el formulario lo trae ya escrito).
   * De equipo: el hotel al que se une.
   */
  hotelName: z.string().nullable(),
  expiresAt: z.iso.datetime({ offset: true }),
  /**
   * Ya tiene cuenta en hostar.ia (por ejemplo, otro hotel del mismo grupo): en lugar de crear
   * una contraseña, confirma la suya.
   */
  existingAccount: z.boolean(),
});
export type Invitation = z.infer<typeof invitationSchema>;

/** Mínimo de la contraseña nueva. Larga mejor que rara: 12 caracteres cualesquiera. */
export const PASSWORD_MIN_LENGTH = 12;

export const signupSchema = z.object({
  token: invitationTokenSchema,
  /** Solo si la cuenta es nueva. */
  name: z.string().trim().min(2).max(120).optional(),
  password: z.string().max(200),
  hotel: z.object({
    name: z.string().trim().min(2).max(120),
    legalName: z.string().trim().min(2).max(200),
    taxId: taxIdSchema,
    address: z.string().trim().min(5).max(300),
  }),
});
export type SignupInput = z.infer<typeof signupSchema>;

/**
 * Otro hotel más, desde «Tus hoteles»: los mismos datos fiscales que en el alta. La cuenta ya
 * existe, así que no hay enlace ni contraseña.
 */
export const newHotelSchema = signupSchema.shape.hotel;
export type NewHotelInput = z.infer<typeof newHotelSchema>;

/** Unirse al equipo de un hotel que ya existe: solo la cuenta, el hotel ya está. */
export const joinSchema = signupSchema.omit({ hotel: true });
export type JoinInput = z.infer<typeof joinSchema>;

/**
 * Lo que devuelve crear o reenviar un enlace. El enlace se enseña UNA vez, a quien lo crea,
 * por si prefiere mandarlo él (por WhatsApp, por ejemplo); en la base solo queda su hash.
 */
export const invitationLinkSchema = z.object({
  id: z.uuid(),
  link: z.url(),
  expiresAt: z.iso.datetime({ offset: true }),
});
export type InvitationLink = z.infer<typeof invitationLinkSchema>;

/**
 * Los pasos del alta, en el orden que cuenta la landing: tu usuario (queda hecho al abrir el
 * enlace), los datos fiscales del hotel (se dan en el alta) y tu Excel. Los tres son
 * imprescindibles: la IA lee el Excel del programa anterior, y del Excel salen los
 * tipos de habitación; el hotel solo dice cuántas habitaciones tiene de cada uno y su precio.
 */
export const ONBOARDING_STEPS = ["account", "hotel", "import"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export const onboardingSchema = z.object({
  completedAt: z.iso.datetime({ offset: true }).nullable(),
  steps: z.array(
    z.object({
      key: z.enum(ONBOARDING_STEPS),
      done: z.boolean(),
    }),
  ),
  /** Lo que ya hay, para que cada paso diga «3 tipos · 18 habitaciones». */
  counts: z.object({
    roomTypes: z.number().int(),
    rooms: z.number().int(),
    pricedTypes: z.number().int(),
    reservations: z.number().int(),
    guests: z.number().int(),
    withoutRoom: z.number().int(),
    unpricedTypes: z.number().int(),
  }),
  roomTypes: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      rooms: z.array(z.string()),
      priced: z.boolean(),
    }),
  ),
});
export type Onboarding = z.infer<typeof onboardingSchema>;

/** Hasta 500 habitaciones por tipo: un hotel grande cabe, una cifra disparatada no. */
const MAX_ROOMS_PER_TYPE = 500;

/**
 * Los tipos de habitación que la IA encontró en el Excel y aún no existen, o los que escribe a
 * mano un hotel nuevo sin reservas («No tengo reservas todavía»). El hotel solo dice cuántas
 * habitaciones tiene de cada uno y su precio por noche («Doble · 50 · 25 €»). Los
 * números se ponen solos (101, 102…) y se cambian después en Ajustes; el precio vale para los
 * próximos 12 meses y se afina en Tarifas.
 */
export const importRoomTypesSchema = z.object({
  types: z
    .array(
      z.object({
        /** El nombre tal como viene en el Excel: así sus filas se emparejan solas. */
        name: z.string().trim().min(1).max(80),
        rooms: z.number().int().min(1).max(MAX_ROOMS_PER_TYPE),
        priceCents: amountCentsSchema,
        /** Las personas que más se vieron en una reserva de ese tipo, según el Excel. */
        maxOccupancy: z.number().int().min(1).max(12),
        /** Los números de habitación que trae el Excel para ese tipo: se crean con ellos. */
        numbers: z.array(z.string().trim().min(1).max(20)).max(MAX_ROOMS_PER_TYPE).optional(),
      }),
    )
    .min(1)
    .max(30),
});
export type ImportRoomTypesInput = z.infer<typeof importRoomTypesSchema>;
