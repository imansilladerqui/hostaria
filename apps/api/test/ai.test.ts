import { addDays, todayIn } from "@hostaria/shared";
import type { INestApplication } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import type pg from "pg";
import request from "supertest";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AiService } from "../src/ai/ai.service.js";
import { EXCLUDED_OPERATIONS, operations } from "../src/ai/aiCatalog.js";
import { FIELD_LABELS } from "../src/ai/aiSummary.js";
import type { Database } from "../src/db/client.js";
import {
  aiActions,
  dailyRates,
  hotels,
  ratePlans,
  reservations,
  roomTypes,
} from "../src/db/schema.js";
import { buildOpenApiDocument } from "../src/openapi/document.js";
import { TEST_PASSWORD } from "./fixtures.js";
import { SimulatedAiClient } from "./simulators/aiSimulator.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

const today = todayIn("Europe/Madrid");
/** «2027-03-10» → «10/03/2027», como lo escribiría recepción. */
const spoken = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
describe("IA del hotel (simulada)", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let owner: TestAgent;
  let reception: TestAgent;
  let colibri: string;
  let type: { id: string; code: string };
  let plan: string;

  beforeAll(async () => {
    app = await createTestApp();
    ({ pool, db } = createTestDatabase());
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  beforeEach(async () => {
    await resetDatabase(db);
    owner = await loginAs(app, "direccion@samplecolibri.test");
    reception = await loginAs(app, "recepcion@samplecolibri.test");
    const [hotel] = await db.select().from(hotels).where(eq(hotels.name, "sample_colibri"));
    colibri = hotel?.id ?? "";
    const [first] = await db
      .select({ id: roomTypes.id, code: roomTypes.code })
      .from(roomTypes)
      .where(and(eq(roomTypes.hotelId, colibri), eq(roomTypes.active, true)))
      .orderBy(asc(roomTypes.sortOrder))
      .limit(1);
    type = { id: first?.id ?? "", code: first?.code ?? "" };
    const [firstPlan] = await db
      .select({ id: ratePlans.id })
      .from(ratePlans)
      .where(and(eq(ratePlans.hotelId, colibri), eq(ratePlans.active, true)))
      .orderBy(asc(ratePlans.createdAt))
      .limit(1);
    plan = firstPlan?.id ?? "";
  });

  /** Una reserva lejos en el futuro, donde el seed no tiene nada. */
  const book = async (offset = 300) => {
    const response = await owner
      .post("/api/reservations")
      .send({
        roomTypeId: type.id,
        ratePlanId: plan,
        checkIn: addDays(today, offset),
        checkOut: addDays(today, offset + 2),
        adults: 2,
        guestName: "Emma Reyes",
      })
      .expect(201);
    return response.body as { id: string; code: string };
  };

  const statusOf = async (id: string) =>
    (await db.select().from(reservations).where(eq(reservations.id, id)))[0];

  /** Pedir un cambio por el chat: devuelve la propuesta que trae la respuesta (o el error). */
  const ask = async (agent: TestAgent, text: string) => {
    const response = await agent.post("/api/ai/chat").send({ text });
    return {
      status: response.status,
      body: response.status === 201 ? response.body[1].action : response.body,
    };
  };

  it("limpieza no puede usarla, y si la IA no está disponible lo dice", async () => {
    const housekeeping = await loginAs(app, "limpieza@samplecolibri.test");
    expect((await ask(housekeeping, "hola")).status).toBe(403);
    // Sin la clave de hostar.ia: el resto del hotel sigue funcionando.
    const withoutAi = await createTestApp(null);
    try {
      const agent = await loginAs(withoutAi, "direccion@samplecolibri.test");
      const response = await ask(agent, "cancela la R-0001");
      expect(response.status).toBe(503);
      expect(response.body.code).toBe("aiUnavailable");
    } finally {
      await withoutAi.close();
    }
  });

  it("el chat responde con las cifras del hotel, propone cambios y cada persona tiene el suyo", async () => {
    const asked = await owner
      .post("/api/ai/chat")
      .send({ text: "¿Cómo va la ocupación?" })
      .expect(201);
    expect(asked.body).toHaveLength(2);
    expect(asked.body[0]).toMatchObject({
      role: "user",
      text: "¿Cómo va la ocupación?",
      action: null,
    });
    expect(asked.body[1].role).toBe("assistant");
    expect(asked.body[1].text).toMatch(/Esta noche tienes \d+ de \d+ habitaciones ocupadas/);

    // Un cambio: la respuesta trae la propuesta, sin ejecutar, y se confirma como siempre.
    const reservation = await book();
    const change = await owner
      .post("/api/ai/chat")
      .send({ text: `cancela la ${reservation.code}` })
      .expect(201);
    const action = change.body[1].action;
    expect(action).toMatchObject({ status: "proposed" });
    expect((await statusOf(reservation.id))?.status).toBe("confirmed");
    await owner.post(`/api/ai/actions/${action.id}/confirm`).expect(200);
    expect((await statusOf(reservation.id))?.status).toBe("cancelled");

    // La conversación se guarda, en orden, con la propuesta ya ejecutada.
    const thread = (await owner.get("/api/ai/chat").expect(200)).body;
    expect(thread.map((message: { role: string }) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
    expect(thread[3].action.status).toBe("executed");

    // Recepción no ve la de dirección; y «empezar de cero» solo borra la propia.
    expect((await reception.get("/api/ai/chat").expect(200)).body).toEqual([]);
    await reception.post("/api/ai/chat").send({ text: "hola" }).expect(201);
    await owner.delete("/api/ai/chat").expect(204);
    expect((await owner.get("/api/ai/chat").expect(200)).body).toEqual([]);
    expect((await reception.get("/api/ai/chat").expect(200)).body).toHaveLength(2);
    await owner.post("/api/ai/chat").send({ text: "" }).expect(400);
  });

  it("la IA es un usuario más: cualquier operación de la API, como la pantalla", async () => {
    // El catálogo cubre todas las rutas documentadas, salvo las que no hace una persona.
    const documented = Object.entries(buildOpenApiDocument().paths ?? {}).flatMap(([path, item]) =>
      Object.keys(item ?? {}).map((method) => `${method.toUpperCase()} ${path}`),
    );
    const covered = new Set([
      ...operations().map((operation) => operation.id),
      ...Object.keys(EXCLUDED_OPERATIONS),
    ]);
    expect(documented.filter((id) => !covered.has(id) && !id.includes(" /api/ai/"))).toEqual([]);
    // Todo campo que puede cambiar una operación tiene su nombre en castellano para el resumen.
    const fields = new Set<string>();
    const walk = (schema: unknown) => {
      if (!schema || typeof schema !== "object") return;
      if (Array.isArray(schema)) return schema.forEach(walk);
      const node = schema as Record<string, unknown>;
      for (const [key, value] of Object.entries((node.properties ?? {}) as object)) {
        fields.add(key);
        walk(value);
      }
      for (const key of ["items", "anyOf", "oneOf", "allOf"]) walk(node[key]);
    };
    for (const operation of operations())
      if (!operation.readOnly) walk([operation.body, operation.query]);
    expect([...fields].filter((field) => !(field in FIELD_LABELS))).toEqual([]);

    const reservation = await book();
    const asked = await owner
      .post("/api/ai/chat")
      .send({ text: `emite la factura de la ${reservation.code}` })
      .expect(201);
    const action = asked.body[1].action;
    expect(action).toMatchObject({ status: "proposed", calls: [{ tool: "propose_operation" }] });
    expect(action.calls[0].summary).toContain(reservation.code);
    // El resumen se lee en castellano, sin nombres de campo ni códigos internos.
    expect(action.calls[0].summary).toContain("Tipo: Simplificada");
    expect(action.calls[0].summary).not.toContain("kind");
    const before = (await owner.get(`/api/reservations/${reservation.id}/invoices`).expect(200))
      .body.invoices;
    expect(before).toHaveLength(0);

    // Confirmar la ejecuta por su ruta, con la sesión de quien confirma.
    const confirmed = await owner.post(`/api/ai/actions/${action.id}/confirm`).send({});
    expect(confirmed.body).toMatchObject({ error: null });
    expect(confirmed.body.status).toBe("executed");
    const after = (await owner.get(`/api/reservations/${reservation.id}/invoices`).expect(200)).body
      .invoices;
    expect(after).toHaveLength(1);

    // Leer también va como la persona: ve lo que vería en la pantalla.
    const ai = app.get(AiService);
    const login = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: "recepcion@samplecolibri.test", password: TEST_PASSWORD })
      .expect(204);
    const cookie = (login.headers["set-cookie"] as unknown as string[])
      .map((line) => line.split(";")[0])
      .join("; ");
    const me = (await ai.runTool({ userId: "", role: "reception", cookie }, "read", {
      operation: "GET /api/auth/me",
    })) as { role: string };
    expect(me.role).toBe("reception");
    // «..» en un parámetro llevaría la llamada a otra ruta que la que dice la operación.
    await expect(
      ai.runTool({ userId: "", role: "reception", cookie }, "read", {
        operation: "GET /api/reservations/{id}",
        params: { id: ".." },
      }),
    ).rejects.toThrow(/no válido/);
    // Sin grupo, solo los grupos: el catálogo entero en cada pregunta saldría caro.
    const groups = (await ai.runTool({ userId: "", role: "reception" }, "list_operations", {})) as {
      areas: { area: string; operations: number }[];
    };
    expect(groups.areas.map((group) => group.area)).toContain("Facturas");
    expect(JSON.stringify(groups)).not.toContain("/api/");
    const list = (await ai.runTool({ userId: "", role: "reception" }, "list_operations", {
      area: "Facturas",
    })) as { id: string }[];
    expect(list.map((operation) => operation.id)).toContain("POST /api/invoices/{id}/rectify");
  });

  it("propone sin ejecutar, y al confirmar ejecuta y lo deja apuntado", async () => {
    const reservation = await book();
    const proposal = await ask(reception, `cancela la ${reservation.code}`);
    expect(proposal.body).toMatchObject({
      status: "proposed",
      calls: [{ tool: "cancel_reservation" }],
    });
    expect(proposal.body.calls[0].summary).toContain(reservation.code);
    // Proponer no toca nada.
    expect((await statusOf(reservation.id))?.status).toBe("confirmed");

    const confirmed = await reception
      .post(`/api/ai/actions/${proposal.body.id}/confirm`)
      .expect(200);
    expect(confirmed.body).toMatchObject({ status: "executed", decidedBy: expect.any(String) });
    expect((await statusOf(reservation.id))?.status).toBe("cancelled");

    // Dos clics no la ejecutan dos veces.
    const again = await reception.post(`/api/ai/actions/${proposal.body.id}/confirm`);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("aiActionClosed");

    const history = await owner.get("/api/ai/actions").expect(200);
    expect(history.body[0]).toMatchObject({ id: proposal.body.id, status: "executed" });
  });

  it("mueve fechas y asigna habitación con los mismos servicios que el panel", async () => {
    const reservation = await book();
    const checkIn = addDays(today, 310);
    const checkOut = addDays(today, 313);
    const proposal = await ask(
      owner,
      `mueve la ${reservation.code} del ${spoken(checkIn)} al ${spoken(checkOut)}`,
    );
    expect(proposal.body.calls).toHaveLength(1);
    await owner.post(`/api/ai/actions/${proposal.body.id}/confirm`).expect(200);
    const moved = await statusOf(reservation.id);
    expect(moved).toMatchObject({ checkIn, checkOut });
  });

  it("si algo falla al confirmar, no se aplica nada y queda el motivo", async () => {
    const reservation = await book();
    const proposal = await ask(owner, `cancela la ${reservation.code}`);
    // Mientras tanto, alguien la cancela a mano.
    await owner.post(`/api/reservations/${reservation.id}/cancel`).expect(200);
    const confirmed = await owner.post(`/api/ai/actions/${proposal.body.id}/confirm`).expect(200);
    expect(confirmed.body.status).toBe("failed");
    expect(confirmed.body.error).toContain("Solo se cancela");
  });

  it("una propuesta caducada no se ejecuta", async () => {
    const reservation = await book();
    const proposal = await ask(owner, `cancela la ${reservation.code}`);
    await db
      .update(aiActions)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(aiActions.id, proposal.body.id));
    const confirmed = await owner.post(`/api/ai/actions/${proposal.body.id}/confirm`).expect(200);
    expect(confirmed.body.status).toBe("expired");
    expect((await statusOf(reservation.id))?.status).toBe("confirmed");
  });

  it("los precios: dirección sí, recepción no", async () => {
    const from = addDays(today, 200);
    const to = addDays(today, 202);
    const text = `pon la ${type.code} a 123 € del ${spoken(from)} al ${spoken(to)}`;

    const denied = await ask(reception, text);
    expect(denied.body).toMatchObject({
      status: "failed",
      error: "Cambiar precios es cosa de dirección.",
    });

    const proposal = await ask(owner, text);
    expect(proposal.body.calls[0].summary).toContain("123,00 €");
    await owner.post(`/api/ai/actions/${proposal.body.id}/confirm`).expect(200);
    const rows = await db
      .select()
      .from(dailyRates)
      .where(and(eq(dailyRates.roomTypeId, type.id), eq(dailyRates.ratePlanId, plan)));
    const touched = rows.filter((row) => row.date >= from && row.date <= to);
    expect(touched.map((row) => row.amountCents)).toEqual([12300, 12300, 12300]);
  });

  it("un código que no existe o una frase que no entiende no proponen nada", async () => {
    const unknown = await ask(owner, "cancela la R-99999");
    expect(unknown.body).toMatchObject({ status: "failed", calls: [] });
    expect(unknown.body.error).toContain("R-99999");
    // Lo que no entiende no deja propuesta: solo contesta.
    const nonsense = await ask(owner, "qué tal el día");
    expect(nonsense.body).toBeNull();
  });

  it("si el proveedor falla, el hotel no ve ni la clave ni el error interno", async () => {
    const failing = await createTestApp(new SimulatedAiClient("401 clave no válida: sk-secreta"));
    try {
      const agent = await loginAs(failing, "direccion@samplecolibri.test");
      const response = await ask(agent, "cancela la R-0001");
      expect(response.status).toBe(502);
      expect(response.body.code).toBe("aiProviderError");
      expect(JSON.stringify(response.body)).not.toContain("sk-secreta");
    } finally {
      await failing.close();
    }
  });

  it("redacta un mensaje con los datos de la reserva", async () => {
    const reservation = await book();
    const draft = await reception
      .post(`/api/ai/reservations/${reservation.id}/draft`)
      .send({ purpose: "welcome" })
      .expect(200);
    expect(draft.body.body).toContain(reservation.code);
    expect(draft.body.body).toContain("Hola, Emma");
  });

  describe("importar reservas", () => {
    const csv = (rows: string[]) =>
      Buffer.from(
        [
          "Localizador;Cliente;Llegada;Salida;Tipo habitación;Adultos;Importe;Canal;Correo",
          ...rows,
        ].join("\n"),
      );

    it("vista previa con el mapeo de la IA, filas malas aparte, y sin duplicar al repetir", async () => {
      const a = addDays(today, 250);
      const b = addDays(today, 253);
      const file = csv([
        `ABC-1;Lucía Martín;${spoken(a)};${spoken(b)};${type.code};2;"345,50 €";Booking.com;lucia@example.com`,
        `ABC-2;Pedro Gil;${a};${b};${type.code};1;210;directa;`,
        `ABC-3;;${spoken(b)};${spoken(a)};XXX;2;nada;;no-es-email`,
      ]);
      const preview = await owner
        .post("/api/ai/import/preview")
        .attach("file", file, { filename: "reservas.csv", contentType: "text/csv" })
        .expect(200);
      expect(preview.body.mapping).toMatchObject({
        reference: "Localizador",
        guestName: "Cliente",
        checkIn: "Llegada",
        checkOut: "Salida",
        roomType: "Tipo habitación",
        totalCents: "Importe",
        source: "Canal",
        guestEmail: "Correo",
      });
      expect(preview.body.rows).toHaveLength(2);
      expect(preview.body.rows[0]).toMatchObject({
        line: 2,
        checkIn: a,
        totalCents: 34550,
        source: "booking",
      });
      expect(preview.body.rejected).toEqual([
        { line: 4, problems: expect.arrayContaining(["Falta el nombre del huésped"]) },
      ]);

      const imported = await owner
        .post("/api/ai/import")
        .send({ rows: preview.body.rows })
        .expect(200);
      expect(imported.body).toMatchObject({ created: 2, skipped: 0, failed: [] });
      const [row] = await db
        .select()
        .from(reservations)
        .where(eq(reservations.externalRef, "ABC-1"));
      expect(row).toMatchObject({ totalCents: 34550, source: "booking" });

      const again = await owner
        .post("/api/ai/import")
        .send({ rows: preview.body.rows })
        .expect(200);
      expect(again.body).toMatchObject({ created: 0, skipped: 2 });
    });

    it("lee también .xlsx con fechas de Excel, y solo dirección importa", async () => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Reservas");
      sheet.addRow(["Huésped", "Entrada", "Salida", "Tipo", "Total"]);
      sheet.addRow([
        "Ana Ruiz",
        new Date(`${addDays(today, 260)}T00:00:00Z`),
        new Date(`${addDays(today, 262)}T00:00:00Z`),
        type.code,
        199.9,
      ]);
      const file = Buffer.from(await workbook.xlsx.writeBuffer());
      const preview = await owner
        .post("/api/ai/import/preview")
        .attach("file", file, { filename: "reservas.xlsx" })
        .expect(200);
      expect(preview.body.rows[0]).toMatchObject({
        guestName: "Ana Ruiz",
        checkIn: addDays(today, 260),
        totalCents: 19990,
        adults: 1,
      });
      await reception
        .post("/api/ai/import/preview")
        .attach("file", file, { filename: "reservas.xlsx" })
        .expect(403);
    });

    it("acepta importaciones grandes (más de 100 KB) y no duplica filas repetidas del mismo Excel", async () => {
      const row = {
        line: 2,
        guestName: "Grupo Repetido",
        checkIn: addDays(today, 270),
        checkOut: addDays(today, 272),
        roomTypeId: type.id,
        roomTypeCode: type.code,
        adults: 2,
        children: 0,
        totalCents: 20000,
        guestEmail: null,
        guestPhone: null,
        source: "direct",
        reference: "REPETIDA-1",
        notes: "x".repeat(400),
      };
      const rows = Array.from({ length: 400 }, (_, index) => ({ ...row, line: index + 2 }));
      expect(JSON.stringify({ rows }).length).toBeGreaterThan(100_000);
      const imported = await owner.post("/api/ai/import").send({ rows }).expect(200);
      expect(imported.body).toMatchObject({ created: 1, skipped: 399 });
      // El resto de rutas sigue con el tope de 100 KB.
      const login = await owner
        .post("/api/auth/login")
        .send({ email: "x@x.test", password: "x".repeat(200_000) });
      expect(login.status).toBe(413);
    });

    it("sin las columnas imprescindibles no sigue", async () => {
      const response = await owner
        .post("/api/ai/import/preview")
        .attach("file", Buffer.from("Nombre;Notas\nAna;hola"), { filename: "x.csv" });
      expect(response.status).toBe(422);
      expect(response.body).toMatchObject({ code: "importColumnsMissing" });
      expect(response.body.fields).toEqual(
        expect.arrayContaining(["checkIn", "checkOut", "roomType", "totalCents"]),
      );
    });
  });
});
