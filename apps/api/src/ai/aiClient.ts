import {
  AI_MODEL,
  type aiToolDefinitions,
  type DraftPurpose,
  type GuestImportField,
  type ImportField,
  type IsoDate,
  type MessageDraft,
  type RoomImportField,
} from "@hostaria/shared";
import type { Env } from "../config/env.js";
import { anthropicProvider } from "./providers/anthropicProvider.js";
import { ModelClient } from "./providers/modelClient.js";

/** Lo mínimo que necesita el modelo para entender una petición del hotel. */
export type AiContext = {
  today: IsoDate;
  hotelName: string;
  roomTypes: { code: string; name: string }[];
  ratePlans: { code: string; name: string }[];
};

/**
 * Cómo está el hotel ahora, en cifras: lo que el chat necesita para responder preguntas
 * generales sin volcar datos de huéspedes. Un adaptador real puede pedir más con herramientas
 * de solo lectura.
 */
export type HotelFacts = {
  roomsTotal: number;
  occupiedTonight: number;
  arrivalsToday: number;
  departuresToday: number;
  /** Reservas que llegan en los próximos 7 días y aún no tienen habitación. */
  unassignedSoon: number;
};

/** Un turno anterior de la conversación: se reenvía entero en cada pregunta. */
export type ChatTurn = { role: "user" | "assistant"; text: string };

/** Lo que devuelve el modelo: una frase y llamadas a herramientas, aún sin validar. */
type AiProposalResult = { reply: string; calls: { tool: string; input: unknown }[] };

/** Lo que devuelve una revisión: un resumen y cada mejora con sus cambios, sin validar. */
export type AiReviewResult = {
  summary: string;
  suggestions: { title: string; why: string; calls: { tool: string; input: unknown }[] }[];
};

/** Los datos de la reserva con los que se redacta un mensaje. Nada más que eso. */
export type DraftFacts = {
  hotelName: string;
  hotelAddress: string;
  guestName: string;
  code: string;
  /** Ya escritas para el mensaje: «22 de diciembre». */
  checkIn: string;
  checkOut: string;
  nights: number;
  roomTypeName: string;
  total: string;
};

/**
 * La IA vista desde hostar.ia: un método por tarea. Cómo se habla con el modelo queda detrás,
 * en `providers/`; el resto del código no lo sabe.
 */
export interface AiClient {
  /**
   * El chat: contesta con lo que sabe del hotel y, si se le pide un cambio, propone llamadas
   * a herramientas, que nadie ejecuta sin confirmar.
   */
  chat(input: {
    text: string;
    history: ChatTurn[];
    context: AiContext & { facts: HotelFacts };
    tools: ReturnType<typeof aiToolDefinitions>;
    /**
     * Ejecuta una herramienta de consulta (`list_operations`, `describe_operation`, `read`) y
     * devuelve el resultado para dárselo al modelo. Lo que cambia datos no pasa por aquí: vuelve
     * como `calls` y se queda en propuesta.
     */
    runTool: (tool: string, input: unknown) => Promise<unknown>;
  }): Promise<AiProposalResult>;
  /**
   * La revisión del hotel: con su estado de ahora (`snapshot`), qué mejoraría. Cada mejora
   * trae sus cambios, las mismas llamadas que el chat, que nadie ejecuta sin confirmar.
   */
  review(input: {
    context: AiContext & { facts: HotelFacts };
    snapshot: string;
    /** Títulos que el hotel ya descartó: no se vuelven a proponer. */
    declined: string[];
    tools: ReturnType<typeof aiToolDefinitions>;
    runTool: (tool: string, input: unknown) => Promise<unknown>;
  }): Promise<AiReviewResult>;
  draftMessage(input: {
    purpose: DraftPurpose;
    language: "es" | "en";
    facts: DraftFacts;
  }): Promise<MessageDraft>;
  /**
   * De todas las pestañas de una exportación, cuál es la de reservas, y qué columna de ella
   * corresponde a cada campo. Ve cabeceras, unas filas y lo que hay encima de cada tabla.
   */
  mapColumns(input: { sheets: SheetSummary[] }): Promise<ColumnsAnswer>;
}

/** Lo que la IA ve de una pestaña: nunca el archivo entero, solo cabeceras y unas filas. */
export type SheetSummary = {
  name: string;
  headers: string[];
  sample: string[][];
  preamble: string[];
  rows: number;
};
/** Una pestaña elegida y qué columna de ella va a cada campo. */
type SheetPick<F extends string> = { sheet: string; mapping: Partial<Record<F, string | null>> };
export type ColumnsAnswer = {
  /** La pestaña de reservas, o null si ninguna lo es. */
  sheet: string | null;
  mapping: Partial<Record<ImportField, string | null>>;
  /** Otra pestaña (u otro archivo) con los datos de los huéspedes, si la hay. */
  guests: SheetPick<GuestImportField> | null;
  /** Otra con la lista de habitaciones, si la hay. */
  rooms: SheetPick<RoomImportField> | null;
};

/** El cliente de la IA, o null si falta la clave. Los tests ponen el suyo, que no llama a nadie. */
export const AI_CLIENT = Symbol("AI_CLIENT");

export const includedAiClient = (env: Env): AiClient | null =>
  env.ANTHROPIC_API_KEY
    ? new ModelClient(anthropicProvider(env.ANTHROPIC_API_KEY, AI_MODEL))
    : null;

/**
 * La clave nunca sale: ni en una respuesta ni en un log. Un SDK que falla suele copiar la
 * petición en su mensaje de error, con la clave dentro.
 */
export const redact = (text: string, secret: string) =>
  secret.length >= 4 ? text.split(secret).join("[clave]") : text;
