import {
  accessRequestInputSchema,
  accessRequestSchema,
  aiActionSchema,
  aiChatMessageSchema,
  aiChatRequestSchema,
  aiConfirmSchema,
  aiReviewRequestSchema,
  aiReviewStateSchema,
  applyImportResultSchema,
  applyImportSchema,
  bookingSettingsSchema,
  bookingStatusSchema,
  bulkRatesSchema,
  cancellationPolicySchema,
  channelReconciliationSchema,
  channelStatusSchema,
  checkInSchema,
  checkinTokenSchema,
  createBookingSchema,
  createCancellationPolicySchema,
  createdBookingSchema,
  createRatePlanSchema,
  createReservationSchema,
  createRoomSchema,
  createRoomTypeSchema,
  dailyRateSchema,
  dismissRequestSchema,
  draftRequestSchema,
  guestPageSchema,
  guestSchema,
  guestSummarySchema,
  guestsPageQuerySchema,
  guestsQuerySchema,
  guestUpdateSchema,
  hotelSchema,
  importCheckSchema,
  importPreviewSchema,
  importReservationsSchema,
  importResultSchema,
  importRoomTypesSchema,
  invitationLinkSchema,
  invitationSchema,
  invitationTokenSchema,
  inviteFromRequestSchema,
  invoiceListQuerySchema,
  invoiceSchema,
  invoiceSummarySchema,
  issueInvoiceSchema,
  joinSchema,
  loginSchema,
  memberRoleSchema,
  meSchema,
  messageDraftSchema,
  moveReservationSchema,
  myHotelSchema,
  newHotelSchema,
  offersSchema,
  onboardingSchema,
  onlineCheckinSchema,
  paymentOnboardingSchema,
  planningQuerySchema,
  planningSchema,
  platformEventSchema,
  platformHotelSchema,
  platformInvitationSchema,
  platformInviteSchema,
  platformSettingsSchema,
  publicCheckinSchema,
  publicHotelSchema,
  ratePlanSchema,
  ratesQuerySchema,
  rectifyInvoiceSchema,
  reservationDetailSchema,
  reservationGuestsSchema,
  reservationInvoicesSchema,
  reservationSchema,
  reservationsQuerySchema,
  roomSchema,
  roomTypeSchema,
  signupSchema,
  staySearchSchema,
  supportAccessSchema,
  suspendHotelSchema,
  switchHotelSchema,
  teamInviteSchema,
  teamSchema,
  translationRowSchema,
  updateBookingSettingsSchema,
  updateCancellationPolicySchema,
  updateHotelSchema,
  updateMeSchema,
  updateRatePlanSchema,
  updateReservationSchema,
  updateRoomSchema,
  updateRoomTypeSchema,
  updateTranslationSchema,
} from "@hostaria/shared";
import { z } from "zod";
import { createDocument, type ZodOpenApiPathsObject } from "zod-openapi";

export type OpenApiDocument = ReturnType<typeof createDocument>;

/**
 * El contrato de la API, generado desde los MISMOS esquemas Zod que validan las peticiones.
 * No hay una documentación aparte que se quede vieja: si cambia un esquema, cambia el contrato.
 * Un test comprueba que cada ruta de Nest está aquí y al revés.
 */

const json = <T extends z.ZodType>(schema: T) => ({ content: { "application/json": { schema } } });

const errorSchema = z.object({ message: z.unknown() }).meta({ id: "Error" });
const errors = {
  "400": { description: "Datos inválidos", ...json(errorSchema) },
  "401": { description: "Sin sesión", ...json(errorSchema) },
  "403": { description: "Tu rol no lo permite", ...json(errorSchema) },
};
const aiErrors = {
  ...errors,
  "429": { description: "Límite de uso de la IA alcanzado", ...json(errorSchema) },
};
const notFound = { "404": { description: "No existe en tu hotel", ...json(errorSchema) } };
const conflict = {
  "409": { description: "Choca con un dato existente o está en uso", ...json(errorSchema) },
};
const idParam = { path: z.object({ id: z.uuid() }) };
const userIdParam = { path: z.object({ userId: z.uuid() }) };
const mailFailed = {
  "502": { description: "No se pudo enviar el correo: no queda nada creado", ...json(errorSchema) },
};
/** A quien no es del equipo de la plataforma, la consola le responde 404: ni le consta. */
const platformErrors = {
  "400": errors["400"],
  "401": errors["401"],
  "404": { description: "No eres del equipo de la plataforma, o no existe", ...json(errorSchema) },
};
const _idempotencyHeader = z.object({ "idempotency-key": z.uuid() });

/** Las cuatro operaciones de un recurso del hotel: listar, crear, modificar y borrar. */
const crud = (options: {
  path: string;
  tag: string;
  name: string;
  schema: z.ZodType;
  create: z.ZodType;
  update: z.ZodType;
}): ZodOpenApiPathsObject => ({
  [options.path]: {
    get: {
      tags: [options.tag],
      summary: `Lista ${options.name}`,
      responses: { "200": { description: "OK", ...json(z.array(options.schema)) }, ...errors },
    },
    post: {
      tags: [options.tag],
      summary: `Crea ${options.name} (dirección)`,
      requestBody: json(options.create),
      responses: {
        "201": { description: "Creado", ...json(options.schema) },
        ...errors,
        ...conflict,
      },
    },
  },
  [`${options.path}/{id}`]: {
    patch: {
      tags: [options.tag],
      summary: `Modifica ${options.name} (dirección)`,
      requestParams: idParam,
      requestBody: json(options.update),
      responses: {
        "200": { description: "OK", ...json(options.schema) },
        ...errors,
        ...notFound,
        ...conflict,
      },
    },
    delete: {
      tags: [options.tag],
      summary: `Borra ${options.name} (dirección)`,
      requestParams: idParam,
      responses: { "204": { description: "Borrado" }, ...errors, ...notFound, ...conflict },
    },
  },
});

export const buildOpenApiDocument = (): OpenApiDocument =>
  createDocument({
    openapi: "3.1.0",
    info: {
      title: "hostar.ia API",
      version: "0.1.0",
      description:
        "API del PMS hostar.ia. Autenticación por cookie de sesión (POST /api/auth/login). Todos los datos son del hotel de tu sesión.",
    },
    paths: {
      "/api/health": {
        get: {
          tags: ["Sistema"],
          summary: "Estado de la API",
          responses: { "200": { description: "OK" } },
        },
      },
      "/api/openapi.json": {
        get: {
          tags: ["Sistema"],
          summary: "Este contrato",
          responses: { "200": { description: "OK" } },
        },
      },
      "/api/auth/login": {
        post: {
          tags: ["Sesión"],
          summary: "Inicia sesión y deja la cookie",
          requestBody: json(loginSchema),
          responses: { "204": { description: "Sesión iniciada" }, ...errors },
        },
      },
      "/api/auth/logout": {
        post: {
          tags: ["Sesión"],
          summary: "Cierra la sesión",
          responses: { "204": { description: "OK" } },
        },
      },
      "/api/auth/me": {
        get: {
          tags: ["Sesión"],
          summary: "Quién eres, tu hotel y tu rol",
          responses: { "200": { description: "OK", ...json(meSchema) }, ...errors },
        },
        patch: {
          tags: ["Sesión"],
          summary: "Cambia tus preferencias (el idioma) y deja la cookie de idioma",
          requestBody: json(updateMeSchema),
          responses: { "200": { description: "OK", ...json(meSchema) }, ...errors },
        },
      },
      "/api/my-hotels": {
        get: {
          tags: ["Sesión"],
          summary: "Tus hoteles, con el estado de hoy de cada uno",
          responses: { "200": { description: "OK", ...json(z.array(myHotelSchema)) }, ...errors },
        },
        post: {
          tags: ["Sesión"],
          summary:
            "Da de alta otro hotel con tu cuenta y la misma IA, y entra en él. Solo dirección",
          requestBody: json(newHotelSchema),
          responses: {
            "201": { description: "La sesión, ya en el hotel nuevo", ...json(meSchema) },
            ...errors,
          },
        },
      },
      "/api/my-hotels/current": {
        post: {
          tags: ["Sesión"],
          summary: "Cambia el hotel de la sesión (sin cerrarla)",
          requestBody: json(switchHotelSchema),
          responses: {
            "200": { description: "La sesión, ya en el otro hotel", ...json(meSchema) },
            ...errors,
          },
        },
      },
      "/api/hotel": {
        get: {
          tags: ["Hotel"],
          summary: "Datos del hotel",
          responses: { "200": { description: "OK", ...json(hotelSchema) }, ...errors },
        },
        patch: {
          tags: ["Hotel"],
          summary: "Modifica los datos del hotel (dirección)",
          requestBody: json(updateHotelSchema),
          responses: { "200": { description: "OK", ...json(hotelSchema) }, ...errors },
        },
      },
      ...crud({
        path: "/api/room-types",
        tag: "Inventario",
        name: "tipos de habitación",
        schema: roomTypeSchema,
        create: createRoomTypeSchema,
        update: updateRoomTypeSchema,
      }),
      ...crud({
        path: "/api/rooms",
        tag: "Inventario",
        name: "habitaciones",
        schema: roomSchema,
        create: createRoomSchema,
        update: updateRoomSchema,
      }),
      ...crud({
        path: "/api/cancellation-policies",
        tag: "Tarifas",
        name: "políticas de cancelación",
        schema: cancellationPolicySchema,
        create: createCancellationPolicySchema,
        update: updateCancellationPolicySchema,
      }),
      ...crud({
        path: "/api/rate-plans",
        tag: "Tarifas",
        name: "planes de tarifa",
        schema: ratePlanSchema,
        create: createRatePlanSchema,
        update: updateRatePlanSchema,
      }),
      "/api/reservations": {
        get: {
          tags: ["Reservas"],
          summary: "Reservas que ocupan alguna noche del rango (máximo 92 días)",
          requestParams: { query: reservationsQuerySchema },
          responses: {
            "200": { description: "OK", ...json(z.array(reservationSchema)) },
            ...errors,
          },
        },
        post: {
          tags: ["Reservas"],
          summary: "Crea una reserva (dirección y recepción). Nunca vende más de lo que hay.",
          requestBody: json(createReservationSchema),
          responses: {
            "201": { description: "Creada", ...json(reservationDetailSchema) },
            ...errors,
            "409": {
              description: "Sin disponibilidad, habitación ocupada o reserva duplicada",
              ...json(errorSchema),
            },
            "422": {
              description: "Sin precio, estancia mínima o demasiadas personas",
              ...json(errorSchema),
            },
          },
        },
      },
      "/api/reservations/{id}": {
        get: {
          tags: ["Reservas"],
          summary: "Reserva con el precio de cada noche y su política de cancelación",
          requestParams: idParam,
          responses: {
            "200": { description: "OK", ...json(reservationDetailSchema) },
            ...errors,
            ...notFound,
          },
        },
        patch: {
          tags: ["Reservas"],
          summary: "Modifica huésped, personas o notas",
          requestParams: idParam,
          requestBody: json(updateReservationSchema),
          responses: {
            "200": { description: "OK", ...json(reservationDetailSchema) },
            ...errors,
            ...notFound,
            ...conflict,
          },
        },
      },
      "/api/reservations/{id}/move": {
        post: {
          tags: ["Reservas"],
          summary: "Mueve fechas, tipo o habitación. Cambiar fechas o tipo vuelve a cotizar.",
          requestParams: idParam,
          requestBody: json(moveReservationSchema),
          responses: {
            "200": { description: "OK", ...json(reservationDetailSchema) },
            ...errors,
            ...notFound,
            ...conflict,
          },
        },
      },
      "/api/reservations/{id}/cancel": {
        post: {
          tags: ["Reservas"],
          summary: "Cancela y calcula la penalización según la política pactada",
          requestParams: idParam,
          responses: {
            "200": { description: "OK", ...json(reservationDetailSchema) },
            ...errors,
            ...notFound,
            ...conflict,
          },
        },
      },
      "/api/reservations/{id}/guests": {
        get: {
          tags: ["Huéspedes"],
          summary: "Los viajeros de una reserva y el estado de su parte",
          requestParams: idParam,
          responses: {
            "200": { description: "OK", ...json(reservationGuestsSchema) },
            ...errors,
            ...notFound,
          },
        },
      },
      "/api/reservations/{id}/check-in": {
        post: {
          tags: ["Huéspedes"],
          summary: "Registra a los viajeros, marca la llegada y deja el parte en la cola",
          requestParams: idParam,
          requestBody: json(checkInSchema),
          responses: {
            "200": { description: "OK", ...json(reservationDetailSchema) },
            ...errors,
            ...notFound,
            ...conflict,
            "422": { description: "Faltan datos de los viajeros", ...json(errorSchema) },
          },
        },
      },
      "/api/reservations/{id}/check-out": {
        post: {
          tags: ["Huéspedes"],
          summary: "Marca la salida; si es anticipada, acorta la estancia",
          requestParams: idParam,
          responses: {
            "200": { description: "OK", ...json(reservationDetailSchema) },
            ...errors,
            ...notFound,
            ...conflict,
          },
        },
      },
      "/api/guests": {
        get: {
          tags: ["Huéspedes"],
          summary: "Busca huéspedes por nombre, email o documento",
          requestParams: { query: guestsQuerySchema },
          responses: {
            "200": { description: "OK", ...json(z.array(guestSummarySchema)) },
            ...errors,
          },
        },
      },
      "/api/guests/page": {
        get: {
          tags: ["Huéspedes"],
          summary:
            "El registro de huéspedes por páginas (size 0 = todos), con el total de la búsqueda",
          requestParams: { query: guestsPageQuerySchema },
          responses: { "200": { description: "OK", ...json(guestPageSchema) }, ...errors },
        },
      },
      "/api/guests/{id}": {
        get: {
          tags: ["Huéspedes"],
          summary: "La ficha completa de un huésped, con su forma de pago habitual",
          requestParams: idParam,
          responses: { "200": { description: "OK", ...json(guestSchema) }, ...errors },
        },
        patch: {
          tags: ["Huéspedes"],
          summary:
            "Completa o corrige la ficha de un huésped (documento, nacionalidad, contacto, dirección). Solo cambia lo que mandes",
          requestParams: idParam,
          requestBody: json(guestUpdateSchema),
          responses: { "200": { description: "OK", ...json(guestSchema) }, ...errors },
        },
      },
      "/api/reservations/{id}/checkin-link": {
        post: {
          tags: ["Huéspedes"],
          summary: "El enlace de check-in online de una reserva confirmada",
          requestParams: idParam,
          responses: {
            "200": { description: "OK", ...json(checkinTokenSchema) },
            ...errors,
            ...conflict,
          },
        },
      },
      "/api/public/checkin/open": {
        post: {
          tags: ["Check-in online"],
          summary: "Qué reserva abre un enlace (sin datos personales)",
          security: [],
          requestBody: json(checkinTokenSchema),
          responses: { "200": { description: "OK", ...json(publicCheckinSchema) }, ...errors },
        },
      },
      "/api/public/checkin": {
        post: {
          tags: ["Check-in online"],
          summary: "El huésped envía sus datos",
          security: [],
          requestBody: json(onlineCheckinSchema),
          responses: { "204": { description: "Guardado" }, ...errors },
        },
      },
      "/api/invoices": {
        get: {
          tags: ["Facturas"],
          summary: "Facturas emitidas entre dos fechas (incluidas), las más nuevas primero",
          requestParams: { query: invoiceListQuerySchema },
          responses: {
            "200": { description: "OK", ...json(z.array(invoiceSummarySchema)) },
            ...errors,
          },
        },
      },
      "/api/invoices/export": {
        get: {
          tags: ["Facturas"],
          summary: "Libro de facturas emitidas del periodo, en CSV (;, coma decimal, BOM)",
          requestParams: { query: invoiceListQuerySchema },
          responses: {
            "200": { description: "CSV", content: { "text/csv": { schema: z.string() } } },
            ...errors,
          },
        },
      },
      "/api/invoices/{id}": {
        get: {
          tags: ["Facturas"],
          summary: "Una factura, con sus líneas, impuestos y rectificaciones",
          requestParams: idParam,
          responses: {
            "200": { description: "OK", ...json(invoiceSchema) },
            ...errors,
            ...notFound,
          },
        },
      },
      "/api/invoices/{id}/pdf": {
        get: {
          tags: ["Facturas"],
          summary: "El PDF de la factura, generado a partir de los datos guardados",
          requestParams: idParam,
          responses: {
            "200": {
              description: "PDF",
              content: { "application/pdf": { schema: z.string().meta({ format: "binary" }) } },
            },
            ...errors,
            ...notFound,
          },
        },
      },
      "/api/invoices/{id}/rectify": {
        post: {
          tags: ["Facturas"],
          summary: "Rectifica la factura entera con otra en negativo (serie R). Solo dirección",
          requestParams: idParam,
          requestBody: json(rectifyInvoiceSchema),
          responses: {
            "201": { description: "Rectificativa emitida", ...json(invoiceSchema) },
            ...errors,
            ...notFound,
            ...conflict,
          },
        },
      },
      "/api/reservations/{id}/invoices": {
        get: {
          tags: ["Facturas"],
          summary: "Facturas de la reserva y lo que queda por facturar",
          requestParams: idParam,
          responses: {
            "200": { description: "OK", ...json(reservationInvoicesSchema) },
            ...errors,
            ...notFound,
          },
        },
        post: {
          tags: ["Facturas"],
          summary: "Emite la factura de la reserva: simplificada (hasta 400 €) o completa",
          requestParams: idParam,
          requestBody: json(issueInvoiceSchema),
          responses: {
            "201": { description: "Factura emitida", ...json(invoiceSchema) },
            ...errors,
            ...notFound,
            ...conflict,
            "422": {
              description: "Por encima de 400 € tiene que ser completa",
              ...json(errorSchema),
            },
          },
        },
      },
      "/api/channel": {
        get: {
          tags: ["Portales"],
          summary:
            "Estado de Channex: envíos pendientes y fallidos, últimos avisos y reconciliación",
          responses: { "200": { description: "OK", ...json(channelStatusSchema) }, ...errors },
        },
      },
      "/api/channel/reconcile": {
        post: {
          tags: ["Portales"],
          summary: "Trae de Channex las reservas que falten y reenvía el año entero",
          responses: {
            "200": { description: "OK", ...json(channelReconciliationSchema) },
            ...errors,
          },
        },
      },
      "/api/channel/updates/retry": {
        post: {
          tags: ["Portales"],
          summary: "Vuelve a encolar los envíos fallidos",
          responses: { "200": { description: "OK", ...json(channelStatusSchema) }, ...errors },
        },
      },
      "/api/ai/review": {
        get: {
          tags: ["IA"],
          summary: "La última revisión del hotel (lo que mejoraría la IA) y si toca otra",
          responses: { "200": { description: "OK", ...json(aiReviewStateSchema) }, ...errors },
        },
        post: {
          tags: ["IA"],
          summary:
            "Revisa el hotel si cambió algo desde la última vez (o siempre, con force) y propone mejoras sin ejecutarlas",
          requestBody: json(aiReviewRequestSchema),
          responses: { "200": { description: "OK", ...json(aiReviewStateSchema) }, ...aiErrors },
        },
      },
      "/api/ai/chat": {
        get: {
          tags: ["IA"],
          summary: "La conversación con hostar.ia de quien pregunta (cada persona, la suya)",
          responses: {
            "200": { description: "OK", ...json(z.array(aiChatMessageSchema)) },
            ...errors,
          },
        },
        post: {
          tags: ["IA"],
          summary:
            "Pregunta en el chat: responde con las cifras del hotel o propone cambios sin ejecutarlos",
          requestBody: json(aiChatRequestSchema),
          responses: {
            "201": {
              description: "La pregunta y la respuesta",
              ...json(z.array(aiChatMessageSchema)),
            },
            ...aiErrors,
          },
        },
        delete: {
          tags: ["IA"],
          summary:
            "Empieza de cero: borra la conversación propia (las propuestas siguen en el registro)",
          responses: { "204": { description: "Borrada" }, ...errors },
        },
      },
      "/api/ai/actions": {
        get: {
          tags: ["IA"],
          summary: "Las últimas propuestas de la IA, con quién las pidió y quién las decidió",
          responses: { "200": { description: "OK", ...json(z.array(aiActionSchema)) }, ...errors },
        },
      },
      "/api/ai/actions/{id}/confirm": {
        post: {
          tags: ["IA"],
          summary:
            "Ejecuta una propuesta (segundo «sí» de la doble confirmación). Las operaciones van por su ruta con la sesión de quien confirma; los secretos (claves) se escriben aquí. Si falla, queda «failed» con el motivo",
          requestParams: idParam,
          requestBody: json(aiConfirmSchema),
          responses: { "200": { description: "OK", ...json(aiActionSchema) }, ...errors },
        },
      },
      "/api/ai/actions/{id}/reject": {
        post: {
          tags: ["IA"],
          summary: "Descarta una propuesta",
          requestParams: idParam,
          responses: { "200": { description: "OK", ...json(aiActionSchema) }, ...errors },
        },
      },
      "/api/ai/reservations/{id}/draft": {
        post: {
          tags: ["IA"],
          summary: "Redacta un mensaje para el huésped. hostar.ia no lo envía",
          requestParams: idParam,
          requestBody: json(draftRequestSchema),
          responses: { "200": { description: "OK", ...json(messageDraftSchema) }, ...aiErrors },
        },
      },
      "/api/ai/import/preview": {
        post: {
          tags: ["IA"],
          summary:
            "Lee uno o varios .xlsx, .xls o .csv (campo «files»): la IA del hotel elige la pestaña de reservas y, si las hay, la de huéspedes y la de habitaciones; decide las columnas, encuentra los tipos de habitación y valida cada fila",
          requestBody: {
            content: {
              "multipart/form-data": {
                schema: z.object({ files: z.array(z.string().meta({ format: "binary" })) }),
              },
            },
          },
          responses: { "200": { description: "OK", ...json(importPreviewSchema) }, ...aiErrors },
        },
      },
      "/api/ai/import": {
        post: {
          tags: ["IA"],
          summary: "Crea las reservas revisadas. Repetirlo no duplica (misma referencia)",
          requestBody: json(importReservationsSchema),
          responses: { "200": { description: "OK", ...json(importResultSchema) }, ...errors },
        },
      },
      "/api/ai/import/check": {
        post: {
          tags: ["IA"],
          summary:
            "Reimportar y revisar: los archivos (campo «files») comparados con lo que ya hay: habitaciones que faltan, reservas nuevas, que no coinciden, canceladas en el archivo o que el archivo no trae. No cambia nada",
          requestBody: {
            content: {
              "multipart/form-data": {
                schema: z.object({ files: z.array(z.string().meta({ format: "binary" })) }),
              },
            },
          },
          responses: { "200": { description: "OK", ...json(importCheckSchema) }, ...errors },
        },
      },
      "/api/ai/import/apply": {
        post: {
          tags: ["IA"],
          summary:
            "Aplica lo elegido tras revisar: crea habitaciones, corrige y cancela reservas, e importa las filas",
          requestBody: json(applyImportSchema),
          responses: { "200": { description: "OK", ...json(applyImportResultSchema) }, ...errors },
        },
      },
      "/api/signup/check": {
        post: {
          tags: ["Alta"],
          summary: "Pública. ¿Vale este enlace de alta? Email, cargo y si ya tiene cuenta",
          requestBody: json(z.object({ token: invitationTokenSchema })),
          responses: {
            "200": { description: "OK", ...json(invitationSchema) },
            "404": { description: "El enlace no existe", ...json(errorSchema) },
            "410": { description: "Caducado o ya usado", ...json(errorSchema) },
          },
        },
      },
      "/api/signup": {
        post: {
          tags: ["Alta"],
          summary: "Pública. Canjea el enlace: cuenta, hotel y sesión abierta (cookie)",
          requestBody: json(signupSchema),
          responses: {
            "204": { description: "Hotel creado y sesión abierta" },
            "401": {
              description: "Ya tiene cuenta y la contraseña no es la suya",
              ...json(errorSchema),
            },
            "410": { description: "Caducado o ya usado", ...json(errorSchema) },
            "422": { description: "Contraseña corta o falta el nombre", ...json(errorSchema) },
          },
        },
      },
      "/api/signup/join": {
        post: {
          tags: ["Alta"],
          summary: "Pública. Canjea un enlace de equipo: cuenta, acceso al hotel y sesión",
          requestBody: json(joinSchema),
          responses: {
            "204": { description: "Dentro del equipo y sesión abierta" },
            "401": {
              description: "Ya tiene cuenta y la contraseña no es la suya",
              ...json(errorSchema),
            },
            "404": { description: "El enlace no existe o no es de equipo", ...json(errorSchema) },
            "409": { description: "Ya está en el equipo de ese hotel", ...json(errorSchema) },
            "410": { description: "Caducado o ya usado", ...json(errorSchema) },
            "422": { description: "Contraseña corta o falta el nombre", ...json(errorSchema) },
          },
        },
      },
      "/api/team": {
        get: {
          tags: ["Equipo"],
          summary: "Quién tiene acceso al hotel y las invitaciones sin usar (dirección)",
          responses: { "200": { description: "OK", ...json(teamSchema) }, ...errors },
        },
      },
      "/api/team/invitations": {
        post: {
          tags: ["Equipo"],
          summary: "Invita a alguien con un rol: manda el correo y devuelve el enlace (dirección)",
          requestBody: json(teamInviteSchema),
          responses: {
            "201": { description: "Enviado", ...json(invitationLinkSchema) },
            ...errors,
            ...conflict,
            ...mailFailed,
          },
        },
      },
      "/api/team/invitations/{id}/resend": {
        post: {
          tags: ["Equipo"],
          summary: "Reenvía con un enlace nuevo: el anterior deja de valer (dirección)",
          requestParams: idParam,
          responses: {
            "200": { description: "Enviado", ...json(invitationLinkSchema) },
            ...errors,
            ...notFound,
            ...mailFailed,
          },
        },
      },
      "/api/team/invitations/{id}": {
        delete: {
          tags: ["Equipo"],
          summary: "Anula una invitación sin usar (dirección)",
          requestParams: idParam,
          responses: { "204": { description: "Anulada" }, ...errors, ...notFound },
        },
      },
      "/api/team/members/{userId}": {
        patch: {
          tags: ["Equipo"],
          summary: "Cambia el rol de alguien del equipo. A ti mismo no: 409 (dirección)",
          requestParams: userIdParam,
          requestBody: json(memberRoleSchema),
          responses: { "204": { description: "Cambiado" }, ...errors, ...notFound, ...conflict },
        },
        delete: {
          tags: ["Equipo"],
          summary: "Quita el acceso y cierra sus sesiones en este hotel (dirección)",
          requestParams: userIdParam,
          responses: { "204": { description: "Quitado" }, ...errors, ...notFound, ...conflict },
        },
      },
      "/api/platform/invitations": {
        get: {
          tags: ["Plataforma"],
          summary: "Los enlaces de alta de hoteles, los últimos 200 (equipo de hostar.ia)",
          responses: {
            "200": { description: "OK", ...json(z.array(platformInvitationSchema)) },
            ...platformErrors,
          },
        },
        post: {
          tags: ["Plataforma"],
          summary: "Invita a un hotel nuevo: manda el correo y devuelve el enlace",
          requestBody: json(platformInviteSchema),
          responses: {
            "201": { description: "Enviado", ...json(invitationLinkSchema) },
            ...platformErrors,
            ...conflict,
            ...mailFailed,
          },
        },
      },
      "/api/platform/invitations/{id}/resend": {
        post: {
          tags: ["Plataforma"],
          summary: "Reenvía con un enlace nuevo: el anterior deja de valer",
          requestParams: idParam,
          responses: {
            "200": { description: "Enviado", ...json(invitationLinkSchema) },
            ...platformErrors,
            ...mailFailed,
          },
        },
      },
      "/api/platform/invitations/{id}": {
        delete: {
          tags: ["Plataforma"],
          summary: "Anula un enlace sin usar",
          requestParams: idParam,
          responses: { "204": { description: "Anulado" }, ...platformErrors },
        },
      },
      "/api/translations/{locale}": {
        get: {
          tags: ["Sistema"],
          summary: "Todos los textos de la web y del panel en un idioma (es o en), sin sesión",
          requestParams: { path: z.object({ locale: z.enum(["es", "en"]) }) },
          responses: {
            "200": { description: "OK", ...json(z.record(z.string(), z.string())) },
            "404": { description: "Ese idioma no existe", ...json(errorSchema) },
          },
        },
      },
      "/api/platform/translations": {
        get: {
          tags: ["Plataforma"],
          summary: "Todos los textos, con el castellano y el inglés de cada clave",
          responses: {
            "200": { description: "OK", ...json(z.array(translationRowSchema)) },
            ...platformErrors,
          },
        },
        put: {
          tags: ["Plataforma"],
          summary:
            "Cambia el texto de una clave en un idioma. Mismas variables entre llaves que antes",
          requestBody: json(updateTranslationSchema),
          responses: {
            "200": { description: "OK", ...json(translationRowSchema) },
            ...platformErrors,
          },
        },
      },
      "/api/access-requests": {
        post: {
          tags: ["Plataforma"],
          summary:
            "«Pide tu alta» desde la landing. Público; 5 por IP y hora. Siempre 202, exista o no",
          requestBody: json(accessRequestInputSchema),
          responses: {
            "202": { description: "Recibida" },
            "400": errors["400"],
            "429": { description: "Demasiadas solicitudes desde esta IP", ...json(errorSchema) },
          },
        },
      },
      "/api/platform/events": {
        get: {
          tags: ["Plataforma"],
          summary: "El registro de la consola: quién hizo qué y sobre qué, lo último primero (500)",
          responses: {
            "200": { description: "OK", ...json(z.array(platformEventSchema)) },
            ...platformErrors,
          },
        },
      },
      "/api/platform/hotels/{id}/suspend": {
        post: {
          tags: ["Plataforma"],
          summary:
            "Da de baja un hotel: cierra sus sesiones, nadie entra y los portales reciben 0 libres. No borra nada",
          requestParams: idParam,
          requestBody: json(suspendHotelSchema),
          responses: {
            "204": { description: "De baja" },
            ...platformErrors,
            ...conflict,
            "422": { description: "El nombre no coincide con el del hotel", ...json(errorSchema) },
          },
        },
      },
      "/api/platform/hotels/{id}/support": {
        post: {
          tags: ["Plataforma"],
          summary:
            "Modo soporte: la sesión del admin entra en el hotel como dirección, solo para mirar y configurar. Oculta los datos personales y lo apunta todo",
          requestParams: idParam,
          responses: { "204": { description: "Dentro" }, ...platformErrors },
        },
      },
      "/api/platform/support": {
        delete: {
          tags: ["Plataforma"],
          summary: "Sale del modo soporte: la sesión vuelve a su hotel o a la consola",
          responses: { "204": { description: "Fuera" }, ...platformErrors, ...conflict },
        },
      },
      "/api/support-accesses": {
        get: {
          tags: ["Plataforma"],
          summary:
            "Los accesos de soporte a este hotel (dirección): quién, cuándo y cuántos cambios",
          responses: { "200": { description: "OK", ...json(z.array(supportAccessSchema)) } },
        },
      },
      "/api/platform/hotels/{id}/reactivate": {
        post: {
          tags: ["Plataforma"],
          summary: "Reactiva un hotel de baja: su equipo vuelve a entrar y vuelve a vender",
          requestParams: idParam,
          responses: { "204": { description: "Activo" }, ...platformErrors, ...conflict },
        },
      },
      "/api/platform/access-requests": {
        get: {
          tags: ["Plataforma"],
          summary: "Las solicitudes de alta de la web, las últimas 200",
          responses: {
            "200": { description: "OK", ...json(z.array(accessRequestSchema)) },
            ...platformErrors,
          },
        },
      },
      "/api/platform/access-requests/{id}/invite": {
        post: {
          tags: ["Plataforma"],
          summary: "Invita desde la solicitud: su email y su hotel; solo falta el cargo",
          requestParams: idParam,
          requestBody: json(inviteFromRequestSchema),
          responses: {
            "201": { description: "Enviado", ...json(invitationLinkSchema) },
            ...platformErrors,
            ...conflict,
            ...mailFailed,
          },
        },
      },
      "/api/platform/access-requests/{id}/dismiss": {
        post: {
          tags: ["Plataforma"],
          summary:
            "Descarta la solicitud; con notify, avisa por correo a quien la pidió (con el motivo, si lo hay)",
          requestParams: idParam,
          requestBody: json(dismissRequestSchema),
          responses: {
            "204": { description: "Descartada" },
            "502": { description: "No se pudo enviar el correo: la solicitud sigue pendiente" },
            ...platformErrors,
            ...conflict,
          },
        },
      },
      "/api/platform/hotels": {
        get: {
          tags: ["Plataforma"],
          summary: "Los hoteles, con recuentos (sin datos de huéspedes)",
          responses: {
            "200": { description: "OK", ...json(z.array(platformHotelSchema)) },
            ...platformErrors,
          },
        },
      },
      "/api/platform/hotels/{id}/channel": {
        post: {
          tags: ["Plataforma"],
          summary: "Conectar un hotel con los portales (crea su propiedad en Channex)",
          requestParams: idParam,
          responses: { "204": { description: "Conectado" }, ...errors },
        },
      },
      "/api/mcp": {
        get: {
          tags: ["Reserva online"],
          summary: "MCP: sin canal de avisos",
          security: [],
          responses: { "405": { description: "Solo POST" } },
        },
        post: {
          tags: ["Reserva online"],
          summary: "Servidor MCP: el asistente de un huésped busca y reserva",
          security: [],
          requestBody: json(z.object({ jsonrpc: z.literal("2.0"), method: z.string() })),
          responses: { "200": { description: "Respuesta JSON-RPC" }, ...errors },
        },
      },
      "/api/booking": {
        get: {
          tags: ["Reserva online"],
          summary: "Ajustes de la reserva online del hotel",
          responses: { "200": { description: "OK", ...json(bookingSettingsSchema) }, ...errors },
        },
        patch: {
          tags: ["Reserva online"],
          summary: "Activarla y elegir su dirección",
          requestBody: json(updateBookingSettingsSchema),
          responses: {
            "200": { description: "OK", ...json(bookingSettingsSchema) },
            ...errors,
            ...conflict,
          },
        },
      },
      "/api/booking/payments": {
        post: {
          tags: ["Reserva online"],
          summary: "Enlace de Stripe para completar el alta de cobros",
          responses: { "200": { description: "OK", ...json(paymentOnboardingSchema) }, ...errors },
        },
      },
      "/api/public/hotels/{slug}": {
        get: {
          tags: ["Reserva online"],
          summary: "El hotel de una página de reservas",
          security: [],
          requestParams: { path: z.object({ slug: z.string() }) },
          responses: { "200": { description: "OK", ...json(publicHotelSchema) }, ...errors },
        },
      },
      "/api/public/hotels/{slug}/search": {
        post: {
          tags: ["Reserva online"],
          summary: "Habitaciones libres y su precio",
          security: [],
          requestParams: { path: z.object({ slug: z.string() }) },
          requestBody: json(staySearchSchema),
          responses: { "200": { description: "OK", ...json(offersSchema) }, ...errors },
        },
      },
      "/api/public/hotels/{slug}/bookings": {
        post: {
          tags: ["Reserva online"],
          summary: "Reservar y obtener el enlace de pago",
          security: [],
          requestParams: { path: z.object({ slug: z.string() }) },
          requestBody: json(createBookingSchema),
          responses: {
            "201": { description: "Creada", ...json(createdBookingSchema) },
            ...errors,
            ...conflict,
          },
        },
      },
      "/api/public/bookings/status": {
        post: {
          tags: ["Reserva online"],
          summary: "Cómo va el pago de una reserva",
          security: [],
          requestBody: json(checkinTokenSchema),
          responses: { "200": { description: "OK", ...json(bookingStatusSchema) }, ...errors },
        },
      },
      "/api/platform/settings": {
        get: {
          tags: ["Plataforma"],
          summary: "Plazo de los enlaces, nombre del remitente, texto del correo y aviso",
          responses: {
            "200": { description: "OK", ...json(platformSettingsSchema) },
            ...platformErrors,
          },
        },
        put: {
          tags: ["Plataforma"],
          summary: "Cambia los ajustes de la plataforma. Las claves no: van en el entorno",
          requestBody: json(platformSettingsSchema),
          responses: {
            "200": { description: "OK", ...json(platformSettingsSchema) },
            ...platformErrors,
          },
        },
      },
      "/api/onboarding": {
        get: {
          tags: ["Alta"],
          summary: "El asistente de Bienvenida: qué pasos están hechos (dirección)",
          responses: { "200": { description: "OK", ...json(onboardingSchema) }, ...errors },
        },
      },
      "/api/onboarding/room-types": {
        post: {
          tags: ["Alta"],
          summary: "Crea los tipos que trae el Excel: cuántas habitaciones y su precio (dirección)",
          requestBody: json(importRoomTypesSchema),
          responses: {
            "201": { description: "Creado", ...json(onboardingSchema) },
            ...errors,
            ...conflict,
          },
        },
      },
      "/api/onboarding/complete": {
        post: {
          tags: ["Alta"],
          summary: "Termina el asistente. 409 si faltan habitaciones o precios (dirección)",
          responses: {
            "200": { description: "OK", ...json(onboardingSchema) },
            ...errors,
            ...conflict,
          },
        },
      },
      "/api/planning": {
        get: {
          tags: ["Reservas"],
          summary:
            "Todo lo que pinta el planning: habitaciones, reservas y libres por noche (máximo 62 días)",
          requestParams: { query: planningQuerySchema },
          responses: { "200": { description: "OK", ...json(planningSchema) }, ...errors },
        },
      },
      "/api/rates": {
        get: {
          tags: ["Tarifas"],
          summary: "Precios por día en un rango (máximo 92 días)",
          requestParams: { query: ratesQuerySchema },
          responses: { "200": { description: "OK", ...json(z.array(dailyRateSchema)) }, ...errors },
        },
        put: {
          tags: ["Tarifas"],
          summary: "Fija el precio de un rango de fechas y días de la semana (dirección)",
          requestBody: json(bulkRatesSchema),
          responses: {
            "200": {
              description: "Días actualizados",
              ...json(z.object({ updated: z.number().int() })),
            },
            ...errors,
          },
        },
      },
    },
  });
