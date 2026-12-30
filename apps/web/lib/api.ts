import type { z } from "zod";

/** Un error de la API con su código HTTP y el mensaje que devolvió. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(ApiError.messageOf(body) ?? `Error ${status}`);
  }

  private static messageOf(body: unknown) {
    if (body && typeof body === "object" && "message" in body) {
      const { message } = body as { message: unknown };
      if (typeof message === "string") return message;
    }
    return null;
  }
}

type Options<T> = {
  schema?: z.ZodType<T>;
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** Solo cabeceras propias de una ruta. */
  headers?: Record<string, string>;
};

/**
 * Única puerta del navegador a la API. Valida cada respuesta con el esquema compartido:
 * si la API cambia el contrato, falla aquí con un error claro y no tres pantallas después.
 */
export const api = async <T = void>(
  path: string,
  { schema, method = "GET", body, headers }: Options<T> = {},
) => {
  // Un archivo (foto del DNI, Excel) va como multipart: el navegador pone la cabecera y el límite.
  const form = body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      ...headers,
      ...(body === undefined || form ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  });
  const data: unknown =
    response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) throw new ApiError(response.status, data);
  return (schema ? schema.parse(data) : data) as T;
};
