import { type ArgumentsHost, Catch, HttpStatus } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";
import type { Response } from "express";

/**
 * La base de datos es la última barrera: códigos únicos, claves foráneas y CHECK.
 * Cuando una regla salta, Postgres lanza un error con un código (SQLSTATE).
 * Este filtro lo traduce a una respuesta HTTP clara en lugar de un 500.
 *
 * Por qué no comprobar antes con un SELECT: entre el SELECT y el INSERT otra petición
 * puede colarse (condición de carrera). La restricción de la base no tiene ese hueco.
 */

interface PostgresError {
  code: string;
  constraint?: string;
  detail?: string;
}

/** Cada restricción, con su `code` estable (lo traduce el panel) y su texto en castellano. */
type Mapped = { code: string; message: string };

const UNIQUE_MESSAGES: Record<string, Mapped> = {
  guests_document_unique: {
    code: "guestDocumentTaken",
    message: "Ya hay otro huésped con ese documento",
  },
  room_types_hotelId_code_unique: {
    code: "duplicateRoomTypeCode",
    message: "Ya existe un tipo de habitación con ese código",
  },
  rooms_hotelId_number_unique: {
    code: "duplicateRoomNumber",
    message: "Ya existe una habitación con ese número",
  },
  rate_plans_hotelId_code_unique: {
    code: "duplicateRatePlanCode",
    message: "Ya existe un plan de tarifa con ese código",
  },
  cancellation_policies_hotelId_name_unique: {
    code: "duplicatePolicyName",
    message: "Ya existe una política con ese nombre",
  },
  users_email_unique: { code: "duplicateEmail", message: "Ya existe un usuario con ese email" },
  reservations_external_ref_unique: {
    code: "duplicateExternalRef",
    message: "Esa reserva del portal ya está importada",
  },
};

const MISSING_REFERENCE_MESSAGES: Record<string, Mapped> = {
  rooms_room_type_fk: {
    code: "roomTypeMissing",
    message: "El tipo de habitación no existe en este hotel",
  },
  rate_plans_cancellation_policy_fk: {
    code: "policyMissing",
    message: "La política de cancelación no existe en este hotel",
  },
  daily_rates_rate_plan_fk: {
    code: "ratePlanMissing",
    message: "El plan de tarifa no existe en este hotel",
  },
  daily_rates_room_type_fk: {
    code: "roomTypeMissing",
    message: "El tipo de habitación no existe en este hotel",
  },
  reservations_room_fk: {
    code: "roomMismatch",
    message: "Esa habitación no existe en este hotel o no es del tipo reservado",
  },
};

/** Drizzle envuelve el error de pg: el código está en el error o en su `cause`. */
const findPostgresError = (error: unknown): PostgresError | null => {
  for (let current = error, depth = 0; current && depth < 3; depth++) {
    if (typeof current === "object" && "code" in current && typeof current.code === "string") {
      if (/^[0-9A-Z]{5}$/.test(current.code)) return current as PostgresError;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return null;
};

/**
 * El error de una restricción de Postgres, traducido. También lo usan quienes atrapan el error
 * para seguir (un SAVEPOINT de la IA, un aviso de portal): así nunca enseñan el SQL crudo.
 */
const mapDatabaseError = (exception: unknown): ({ status: number } & Mapped) | null => {
  const error = findPostgresError(exception);
  if (!error) return null;
  const constraint = error.constraint ?? "";
  switch (error.code) {
    case "23505": // unique_violation
      return {
        status: HttpStatus.CONFLICT,
        ...(UNIQUE_MESSAGES[constraint] ?? {
          code: "duplicate",
          message: "Ese registro ya existe",
        }),
      };
    case "23503": // foreign_key_violation
      // "is still referenced" = intentas borrar algo que otros usan.
      // "is not present" = apuntas a algo que no existe (o es de otro hotel).
      if (error.detail?.includes("is still referenced")) {
        return {
          status: HttpStatus.CONFLICT,
          code: "inUse",
          message: "No se puede borrar: está en uso",
        };
      }
      return {
        status: HttpStatus.BAD_REQUEST,
        ...(MISSING_REFERENCE_MESSAGES[constraint] ?? {
          code: "missingReference",
          message: "Una referencia no existe",
        }),
      };
    case "23P01": // exclusion_violation: dos reservas en la misma habitación y noche
      return {
        status: HttpStatus.CONFLICT,
        code: "roomOccupied",
        message: "Esa habitación ya está ocupada en alguna de esas noches",
      };
    case "23514": // check_violation
      return {
        status: HttpStatus.BAD_REQUEST,
        code: "ruleViolated",
        message: "Los datos no cumplen una regla del sistema",
      };
    default:
      return null;
  }
};

/**
 * Por qué falló algo, en una frase para quien lo lee: el mensaje de un error de la API, el de
 * una restricción de la base, o uno genérico (el detalle técnico va al log, no a la pantalla).
 */
export const reasonOf = (error: unknown) => {
  const response = (error as { getResponse?: () => unknown }).getResponse?.();
  const message = (response as { message?: unknown } | undefined)?.message;
  if (typeof message === "string") return message;
  return mapDatabaseError(error)?.message ?? "Error inesperado: revisa los registros de la API";
};

@Catch()
export class DatabaseErrorFilter extends BaseExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost) {
    const mapped = mapDatabaseError(exception);
    if (!mapped) {
      super.catch(exception, host);
      return;
    }
    host.switchToHttp().getResponse<Response>().status(mapped.status).json(mapped);
  }
}
