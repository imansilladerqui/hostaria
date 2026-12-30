import {
  AI_API_TOOLS,
  AI_TOOLS,
  type AiToolCall,
  type AiToolName,
  bulkRatesSchema,
  formatReservationCode,
  type Role,
} from "@hostaria/shared";
import { and, asc, eq } from "drizzle-orm";
import type { Database } from "../db/client.js";
import { ratePlans, reservations, rooms, roomTypes } from "../db/schema.js";
import { findOperation } from "./aiCatalog.js";
import { describeFields } from "./aiSummary.js";
import {
  reservationNumber,
  resolveNames,
  resolvePathParam,
  roomNumber,
  UnknownName,
} from "./screenNames.js";

/**
 * Las herramientas de la IA, del lado de la API: resolver lo que propone el modelo
 * (códigos → filas del hotel) y explicarlo en una frase. Ejecutar lo hace `AiService` con los
 * mismos servicios que usa el panel.
 */

/** Quién puede confirmar cada herramienta: las mismas reglas que sus rutas en la API. */
export const TOOL_ROLES: Record<AiToolName, Role[]> = {
  assign_room: ["owner", "reception"],
  move_reservation: ["owner", "reception"],
  cancel_reservation: ["owner", "reception"],
  set_price: ["owner"],
};

/** Una llamada ya resuelta: los ids que hacen falta para ejecutarla y su resumen legible. */
export type ResolvedShortcut = AiToolCall & {
  summary: string;
  secrets?: string[];
  ids: {
    reservationId?: string;
    roomId?: string;
    roomTypeId?: string;
    ratePlanId?: string;
  };
};

/** Cualquier operación de la API, ya con los ids puestos. Se ejecuta por su ruta HTTP. */
export type ResolvedOperation = {
  tool: "propose_operation";
  operation: string;
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: unknown;
  summary: string;
  /** Campos que escribe la persona al confirmar (claves, contraseñas). */
  secrets: string[];
};

export type ResolvedCall = ResolvedShortcut | ResolvedOperation;

export const isOperation = (call: ResolvedCall): call is ResolvedOperation =>
  call.tool === "propose_operation";

/**
 * Lo que no se deshace con otro clic: cancelar o borrar, facturas, tocar el equipo o las claves. Eso pide un «¿seguro?»; lo demás, un clic.
 */
const GRAVE_PATH = /cancel|invoice|team|member|invitation|integration|secret|password|support/i;
export const isGrave = (call: ResolvedCall) => {
  if (call.tool === "cancel_reservation") return true;
  if (!isOperation(call)) return false;
  const [method = "", path = ""] = call.operation.split(" ");
  return method === "DELETE" || GRAVE_PATH.test(path) || call.secrets.length > 0;
};

/**
 * A veces el modelo pide como «operación» uno de los atajos («set_price» dentro de
 * `propose_operation`). Se entiende como el atajo, con el cuerpo como sus datos.
 */
export const unwrapShortcut = (raw: { tool: string; input: unknown }) => {
  if (raw.tool !== "propose_operation" || typeof raw.input !== "object" || raw.input === null)
    return raw;
  const { operation, body } = raw.input as { operation?: unknown; body?: unknown };
  return typeof operation === "string" && Object.hasOwn(AI_TOOLS, operation)
    ? { tool: operation, input: body ?? {} }
    : raw;
};

/** Lo que propone el modelo con `propose_operation`, validado; si no encaja, null. */
export const parseOperationCall = (raw: { tool: string; input: unknown }) => {
  if (raw.tool !== "propose_operation") return null;
  const parsed = AI_API_TOOLS.propose_operation.input.safeParse(raw.input);
  return parsed.success ? parsed.data : null;
};

/**
 * Resuelve una operación: existe, cambia datos, tiene todos sus parámetros. Un código de reserva
 * en la ruta se convierte en su id (la IA habla como recepción). Los secretos se quitan del
 * cuerpo: si el modelo los puso, no se guardan; los escribe la persona al confirmar.
 */
export const resolveOperation = async (
  db: Database,
  hotelId: string,
  input: {
    operation: string;
    params?: Record<string, string>;
    query?: Record<string, unknown>;
    body?: unknown;
  },
): Promise<ResolvedOperation> => {
  const operation = findOperation(input.operation);
  if (!operation) throw new ProposalProblem(`No existe la operación «${input.operation}».`);
  if (operation.readOnly) {
    throw new ProposalProblem(`«${operation.summary}» solo consulta: no hace falta confirmarla.`);
  }
  const params: Record<string, string> = {};
  const labels: string[] = [];
  for (const name of operation.pathParams) {
    const value = input.params?.[name]?.trim();
    if (!value) throw new ProposalProblem(`Falta «${name}» para «${operation.summary}».`);
    if (value === "." || value === "..") {
      throw new ProposalProblem(`«${name}» no es válido para «${operation.summary}».`);
    }
    if (reservationNumber(value) !== null && !/^[0-9a-f-]{36}$/i.test(value)) {
      const reservation = await findReservation(db, value);
      params[name] = reservation.id;
      labels.push(label(reservation));
    } else {
      params[name] = await named(resolvePathParam(db, operation.path, name, value));
    }
  }
  const body =
    input.body && typeof input.body === "object" && !Array.isArray(input.body)
      ? await named(
          resolveNames(
            db,
            Object.fromEntries(
              Object.entries(input.body as Record<string, unknown>).filter(
                ([key]) => !operation.secrets.includes(key),
              ),
            ),
          ),
        )
      : input.body;
  const query = await named(resolveNames(db, input.query ?? {}));
  const details = [
    ...labels,
    ...(await describeFields(db, hotelId, {
      ...query,
      ...(body && typeof body === "object" && !Array.isArray(body) ? body : {}),
    })),
  ];
  return {
    tool: "propose_operation",
    operation: operation.id,
    params,
    query,
    body,
    summary: `${operation.summary}${details.length ? ` · ${details.join(" · ")}` : ""}`,
    secrets: operation.secrets,
  };
};

/** Un problema de la propuesta (un código que no existe…): se explica, no se ejecuta nada. */
export class ProposalProblem extends Error {}

/** Lo que se ve en pantalla, traducido; si no existe, es un problema de la propuesta. */
const named = <T>(work: Promise<T>) =>
  work.catch((error: unknown) => {
    throw error instanceof UnknownName ? new ProposalProblem(error.message) : error;
  });

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** «2026-12-28» → «28 dic». */
const shortDate = (date: string) =>
  `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
const stay = (checkIn: string, checkOut: string) =>
  `${shortDate(checkIn)} → ${shortDate(checkOut)}`;
export const euros = (cents: number) =>
  `${(cents / 100).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

const findReservation = async (db: Database, code: string) => {
  const number = reservationNumber(code) ?? -1;
  const [row] = await db
    .select({
      id: reservations.id,
      code: reservations.code,
      status: reservations.status,
      guestName: reservations.guestName,
      checkIn: reservations.checkIn,
      checkOut: reservations.checkOut,
      roomTypeId: reservations.roomTypeId,
    })
    .from(reservations)
    .where(eq(reservations.code, number));
  if (!row) throw new ProposalProblem(`No hay ninguna reserva ${code}.`);
  return row;
};

const label = (row: { code: number; guestName: string }) =>
  `${formatReservationCode(row.code)} (${row.guestName})`;

/**
 * Resuelve una llamada dentro del hotel. La RLS ya limita las filas a este hotel: un código de
 * otro hotel no existe aquí.
 */
export const resolveCall = async (db: Database, call: AiToolCall): Promise<ResolvedShortcut> => {
  switch (call.tool) {
    case "assign_room": {
      const reservation = await findReservation(db, call.input.reservation);
      const [room] = await db
        .select({ id: rooms.id, roomTypeId: rooms.roomTypeId, active: rooms.active })
        .from(rooms)
        .where(eq(rooms.number, roomNumber(call.input.room)));
      if (!room?.active) throw new ProposalProblem(`No hay ninguna habitación ${call.input.room}.`);
      const changesType = room.roomTypeId !== reservation.roomTypeId;
      return {
        ...call,
        ids: {
          reservationId: reservation.id,
          roomId: room.id,
          roomTypeId: changesType ? room.roomTypeId : undefined,
        },
        summary: `Asignar la ${call.input.room} a ${label(reservation)}, ${stay(reservation.checkIn, reservation.checkOut)}${changesType ? ". Es de otro tipo: se recalcula el precio" : ""}`,
      };
    }
    case "move_reservation": {
      const reservation = await findReservation(db, call.input.reservation);
      const checkIn = call.input.checkIn ?? reservation.checkIn;
      const checkOut = call.input.checkOut ?? reservation.checkOut;
      if (checkOut <= checkIn)
        throw new ProposalProblem("La salida tiene que ir después de la llegada.");
      if (checkIn === reservation.checkIn && checkOut === reservation.checkOut) {
        throw new ProposalProblem(
          `${formatReservationCode(reservation.code)} ya tiene esas fechas.`,
        );
      }
      return {
        ...call,
        input: { ...call.input, checkIn, checkOut },
        ids: { reservationId: reservation.id },
        summary: `Cambiar las fechas de ${label(reservation)}: ${stay(reservation.checkIn, reservation.checkOut)} pasa a ${stay(checkIn, checkOut)}. Se recalcula el precio`,
      };
    }
    case "cancel_reservation": {
      const reservation = await findReservation(db, call.input.reservation);
      if (reservation.status !== "confirmed") {
        throw new ProposalProblem(
          `${formatReservationCode(reservation.code)} no se puede cancelar: no está confirmada o el huésped ya llegó.`,
        );
      }
      return {
        ...call,
        ids: { reservationId: reservation.id },
        summary: `Cancelar ${label(reservation)}, ${stay(reservation.checkIn, reservation.checkOut)}, con su política de cancelación`,
      };
    }
    case "set_price": {
      // «DOB», «Doble» o «doble superior»: por código o por nombre.
      const ids = await named(
        resolveNames(db, {
          roomTypeId: call.input.roomType,
          ...(call.input.ratePlan ? { ratePlanId: call.input.ratePlan } : {}),
        }),
      );
      const [type] = await db
        .select({ id: roomTypes.id, name: roomTypes.name })
        .from(roomTypes)
        .where(eq(roomTypes.id, String(ids.roomTypeId)));
      if (!type)
        throw new ProposalProblem(`No hay ningún tipo de habitación ${call.input.roomType}.`);
      // Sin plan, el principal: el activo más antiguo.
      const [plan] = await db
        .select({ id: ratePlans.id, name: ratePlans.name })
        .from(ratePlans)
        .where(
          ids.ratePlanId
            ? eq(ratePlans.id, String(ids.ratePlanId))
            : and(eq(ratePlans.active, true)),
        )
        .orderBy(asc(ratePlans.createdAt))
        .limit(1);
      if (!plan)
        throw new ProposalProblem(`No hay ningún plan ${call.input.ratePlan ?? "activo"}.`);
      const range = bulkRatesSchema.safeParse({
        ratePlanId: plan.id,
        roomTypeIds: [type.id],
        from: call.input.from,
        to: call.input.to,
        amountCents: call.input.amountCents,
      });
      if (!range.success) throw new ProposalProblem("Ese rango de fechas no es válido.");
      const days =
        call.input.from === call.input.to
          ? `el ${shortDate(call.input.from)}`
          : `del ${shortDate(call.input.from)} al ${shortDate(call.input.to)}`;
      return {
        ...call,
        ids: { roomTypeId: type.id, ratePlanId: plan.id },
        summary: `${type.name} · ${plan.name} a ${euros(call.input.amountCents)} la noche ${days}`,
      };
    }
  }
};
