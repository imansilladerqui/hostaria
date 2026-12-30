import { buildOpenApiDocument } from "../openapi/document.js";

/**
 * El catálogo de operaciones de la IA: todas las rutas del contrato OpenAPI, las mismas que usan
 * las pantallas. El test del contrato obliga a que el OpenAPI tenga exactamente las rutas que
 * existen, así que una pantalla nueva es también una operación nueva para la IA. Solo quedan
 * fuera las que no hace una persona con su sesión (abajo, con el motivo).
 */

export const EXCLUDED_OPERATIONS: Record<string, string> = {
  "GET /api/health": "Estado técnico de la API",
  "GET /api/openapi.json": "El propio contrato",
  "POST /api/auth/login": "Se hace sin sesión, con contraseña",
  "POST /api/signup/check": "Alta de un hotel nuevo, sin sesión",
  "POST /api/signup": "Alta de un hotel nuevo, sin sesión",
  "POST /api/signup/join": "Aceptar una invitación, sin sesión",
  "POST /api/access-requests": "Formulario público de la landing",
  "GET /api/mcp": "Servidor MCP para los asistentes de los huéspedes",
  "POST /api/mcp": "Servidor MCP para los asistentes de los huéspedes",
  "GET /api/booking": "Se mira en Ajustes",
  "PATCH /api/booking": "Abrir la venta online lo decide una persona en Ajustes",
  "POST /api/booking/payments": "El alta de cobros la hace una persona",
  "GET /api/public/hotels/{slug}": "La página pública de reservas",
  "POST /api/public/hotels/{slug}/search": "La página pública de reservas",
  "POST /api/public/hotels/{slug}/bookings": "La página pública de reservas",
  "POST /api/public/bookings/status": "La página pública de reservas",
  "POST /api/public/checkin/open": "Lo usa el huésped con su enlace, sin sesión",
  "POST /api/public/checkin": "Lo usa el huésped con su enlace, sin sesión",
  "POST /api/reservations/{id}/checkin-link": "El enlace privado lo copia una persona",
  "GET /api/translations/{locale}": "Los textos de la web, para pintarla",
};
/** Las rutas de la propia IA (chat, propuestas…): llamarse a sí misma sería un bucle. */
const isAiRoute = (path: string) => path.startsWith("/api/ai/");

/** Campos que escribe la persona al confirmar y nunca pasan por la IA: claves y contraseñas. */
const SECRET_FIELD = /(apikey|password|secret|token)$/i;

type JsonSchema = Record<string, unknown>;

export type Operation = {
  /** «POST /api/reservations/{id}/cancel» */
  id: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  area: string;
  summary: string;
  /** GET: se ejecuta al momento. El resto es una propuesta que la persona confirma. */
  readOnly: boolean;
  pathParams: string[];
  query: JsonSchema | null;
  body: JsonSchema | null;
  /** Campos del cuerpo que son secretos: los escribe la persona al confirmar. */
  secrets: string[];
};

/** Sustituye los `$ref` por el esquema al que apuntan: la IA recibe esquemas completos. */
const inline = (schema: unknown, components: Record<string, unknown>, depth = 0): unknown => {
  if (depth > 20 || schema === null || typeof schema !== "object") return schema;
  if (Array.isArray(schema)) return schema.map((item) => inline(item, components, depth + 1));
  const record = schema as Record<string, unknown>;
  if (typeof record.$ref === "string") {
    const name = record.$ref.replace("#/components/schemas/", "");
    return inline(components[name], components, depth + 1);
  }
  return Object.fromEntries(
    Object.entries(record)
      // Los patrones de fecha y uuid son larguísimos y no ayudan al modelo: el formato basta.
      .filter(([key]) => key !== "pattern")
      .map(([key, value]) => [key, inline(value, components, depth + 1)]),
  );
};

const build = (): Operation[] => {
  const document = buildOpenApiDocument();
  const components = (document.components?.schemas ?? {}) as Record<string, unknown>;
  return Object.entries(document.paths ?? {}).flatMap(([path, item]) =>
    Object.entries(item ?? {}).flatMap(([method, raw]) => {
      const id = `${method.toUpperCase()} ${path}`;
      if (id in EXCLUDED_OPERATIONS || isAiRoute(path)) return [];
      const operation = raw as {
        tags?: string[];
        summary?: string;
        parameters?: { in: string; name: string; schema?: unknown; required?: boolean }[];
        requestBody?: { content?: Record<string, { schema?: unknown }> };
      };
      const parameters = operation.parameters ?? [];
      const queryParams = parameters.filter((parameter) => parameter.in === "query");
      const body = inline(
        operation.requestBody?.content?.["application/json"]?.schema ?? null,
        components,
      ) as JsonSchema | null;
      const properties = (body?.properties ?? {}) as Record<string, unknown>;
      return [
        {
          id,
          method: method.toUpperCase() as Operation["method"],
          path,
          area: operation.tags?.[0] ?? "Otros",
          summary: operation.summary ?? id,
          readOnly: method === "get",
          pathParams: parameters
            .filter((parameter) => parameter.in === "path")
            .map((parameter) => parameter.name),
          query: queryParams.length
            ? {
                type: "object",
                properties: Object.fromEntries(
                  queryParams.map((parameter) => [
                    parameter.name,
                    inline(parameter.schema, components),
                  ]),
                ),
                required: queryParams
                  .filter((parameter) => parameter.required)
                  .map((parameter) => parameter.name),
              }
            : null,
          body,
          secrets: Object.keys(properties).filter((name) => SECRET_FIELD.test(name)),
        },
      ];
    }),
  );
};

let cached: Operation[] | null = null;
/** El catálogo, calculado una vez: el contrato no cambia mientras la API está en marcha. */
export const operations = () => {
  cached ??= build();
  return cached;
};

/**
 * Qué hay en cada grupo, para que la IA elija sin leer el catálogo entero (85 operaciones son
 * unos 4.000 tokens en cada pregunta; los grupos, unos 300). Un grupo nuevo sin descripción
 * sale con su nombre, sin más.
 */
const AREA_DESCRIPTIONS: Record<string, string> = {
  Sesión: "Quién soy, mi cuenta, mi contraseña, cambiar de hotel",
  Hotel: "Datos del hotel: nombre, dirección, NIF, zona horaria",
  Inventario: "Tipos de habitación y habitaciones",
  Tarifas: "Planes de tarifa, precios por noche, cierres y estancia mínima",
  Reservas: "Reservas, planning, llegadas, salidas, cambios y cancelaciones",
  Huéspedes: "Fichas de huéspedes, check-in y check-out",
  Facturas: "Facturas, rectificativas y el libro para la gestoría",
  Portales: "Portales de reservas (Booking, Airbnb…) vía Channex: estado y cuadre",
  Equipo: "Personas del equipo, invitaciones y roles",
  Plataforma: "Consola de hostar.ia: solo para el equipo de hostar.ia, no para el hotel",
  Alta: "Puesta en marcha del hotel: pasos de la bienvenida",
};

/** Los grupos, con qué tienen y cuántas operaciones hay en cada uno. */
export const operationAreas = () => {
  const counts = new Map<string, number>();
  for (const operation of operations()) {
    counts.set(operation.area, (counts.get(operation.area) ?? 0) + 1);
  }
  return [...counts].map(([area, count]) => ({
    area,
    description: AREA_DESCRIPTIONS[area] ?? area,
    operations: count,
  }));
};

export const findOperation = (id: string) =>
  operations().find((operation) => operation.id === id.trim().replace(/\s+/, " ")) ?? null;
