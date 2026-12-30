import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { addDays, todayIn } from "@hostaria/shared";
import type { INestApplication } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LoginThrottle } from "../src/auth/loginThrottle.js";
import type { Database } from "../src/db/client.js";
import { APP_ROLE } from "../src/db/hotelScope.js";
import { dailyRates, hotelInvitations, memberships, ratePlans, users } from "../src/db/schema.js";
import { InvitationsService } from "../src/onboarding/invitations.service.js";
import { TEST_PASSWORD } from "./fixtures.js";
import { createTestApp, createTestDatabase, resetDatabase } from "./testApp.js";

const HOTEL = {
  name: "Hotel Mar",
  legalName: "Hotel Mar Cádiz SL",
  taxId: "B11223344",
  address: "Paseo Marítimo 12, 11010 Cádiz",
};
// contraseña de prueba de este test.
const NEW_PASSWORD = "una-contraseña-larga-de-prueba";

describe("alta de un hotel por invitación y asistente de Bienvenida", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let invitations: InvitationsService;

  beforeAll(async () => {
    app = await createTestApp();
    ({ pool, db } = createTestDatabase());
    invitations = new InvitationsService(db, new LoginThrottle());
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  beforeEach(async () => {
    await resetDatabase(db);
  });

  const invite = (email = "ana@hotelmar.test", jobTitle: "owner" | "manager" = "manager") =>
    invitations.createHotel({ email, jobTitle, hotelName: "Hotel Mar" });

  /** Da de alta con un enlace nuevo y devuelve un agente con la sesión ya abierta. */
  const signUp = async () => {
    const { token } = await invite();
    const agent = request.agent(app.getHttpServer());
    await agent
      .post("/api/signup")
      .send({ token, name: "Ana Torres", password: NEW_PASSWORD, hotel: HOTEL })
      .expect(204);
    return agent;
  };

  it("el enlace dice a quién va, y al canjearlo crea cuenta, hotel y acceso como dirección", async () => {
    const { token } = await invite();
    const server = request(app.getHttpServer());
    const check = await server.post("/api/signup/check").send({ token }).expect(200);
    expect(check.body).toMatchObject({
      email: "ana@hotelmar.test",
      jobTitle: "manager",
      hotelName: "Hotel Mar",
      existingAccount: false,
    });

    const agent = request.agent(app.getHttpServer());
    await agent
      .post("/api/signup")
      .send({ token, name: "Ana Torres", password: NEW_PASSWORD, hotel: HOTEL })
      .expect(204);
    // Del alta se entra directo: la cookie de sesión ya está puesta.
    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body).toMatchObject({
      user: { email: "ana@hotelmar.test", name: "Ana Torres" },
      hotel: { name: "Hotel Mar", onboarded: false },
      role: "owner",
    });
    // Gerente: mismo rol que el dueño; el cargo queda apuntado, sin dar permisos.
    const [membership] = await db
      .select({ jobTitle: memberships.jobTitle })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(users.email, "ana@hotelmar.test"));
    expect(membership?.jobTitle).toBe("manager");
    // Y con la contraseña nueva entra por el login de siempre.
    await server
      .post("/api/auth/login")
      .send({ email: "ana@hotelmar.test", password: NEW_PASSWORD })
      .expect(204);
    // En la base, el hash del token: nunca el token.
    const [stored] = await db.select().from(hotelInvitations);
    expect(stored?.tokenHash).not.toContain(token);
    expect(stored?.usedAt).not.toBeNull();
  });

  it("un enlace solo vale una vez, ni siquiera con dos pestañas a la vez", async () => {
    const { token } = await invite();
    const body = { token, name: "Ana Torres", password: NEW_PASSWORD, hotel: HOTEL };
    const server = request(app.getHttpServer());
    const [first, second] = await Promise.all([
      server.post("/api/signup").send(body),
      server.post("/api/signup").send({ ...body, hotel: { ...HOTEL, name: "Hotel Mar 2" } }),
    ]);
    expect([first.status, second.status].sort()).toEqual([204, 410]);
    const again = await server.post("/api/signup/check").send({ token });
    expect(again.status).toBe(410);
    expect(again.body.code).toBe("invitationUsed");
  });

  it("un enlace caducado o inventado no sirve", async () => {
    const { token } = await invite();
    await db.update(hotelInvitations).set({ expiresAt: new Date(Date.now() - 1000) });
    const server = request(app.getHttpServer());
    const expired = await server.post("/api/signup/check").send({ token });
    expect(expired.status).toBe(410);
    expect(expired.body.code).toBe("invitationExpired");
    const signup = await server
      .post("/api/signup")
      .send({ token, name: "Ana Torres", password: NEW_PASSWORD, hotel: HOTEL });
    expect(signup.status).toBe(410);
    const invented = await server.post("/api/signup/check").send({ token: "x".repeat(43) });
    expect(invented.status).toBe(404);
  });

  it("si algo falla, el enlace sigue sin usar: contraseña corta o sin nombre", async () => {
    const { token } = await invite();
    const server = request(app.getHttpServer());
    const short = await server
      .post("/api/signup")
      .send({ token, name: "Ana Torres", password: "corta", hotel: HOTEL });
    expect(short.status).toBe(422);
    expect(short.body.code).toBe("passwordTooShort");
    const noName = await server
      .post("/api/signup")
      .send({ token, password: NEW_PASSWORD, hotel: HOTEL });
    expect(noName.body.code).toBe("nameMissing");
    await server.post("/api/signup/check").send({ token }).expect(200);
  });

  it("quien ya tiene cuenta (otro hotel del grupo) confirma su contraseña y suma el hotel", async () => {
    const { token } = await invite("direccion@samplecolibri.test", "owner");
    const server = request(app.getHttpServer());
    const check = await server.post("/api/signup/check").send({ token }).expect(200);
    expect(check.body.existingAccount).toBe(true);
    const wrong = await server
      .post("/api/signup")
      .send({ token, password: "no-es-la-suya-123", hotel: HOTEL });
    expect(wrong.status).toBe(401);

    const agent = request.agent(app.getHttpServer());
    await agent
      .post("/api/signup")
      .send({ token, password: TEST_PASSWORD, hotel: HOTEL })
      .expect(204);
    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body.hotel.name).toBe("Hotel Mar");
    const mine = await agent.get("/api/my-hotels").expect(200);
    expect(mine.body.map((hotel: { name: string }) => hotel.name)).toContain("sample_colibri");
  });

  it("el hotel nuevo empieza vacío: no ve nada de los demás", async () => {
    const agent = await signUp();
    expect((await agent.get("/api/room-types").expect(200)).body).toEqual([]);
    expect((await agent.get("/api/guests").expect(200)).body).toMatchObject([]);
  });

  it("el asistente: tres pasos imprescindibles, y la IA lee el Excel", async () => {
    const agent = await signUp();
    const start = await agent.get("/api/onboarding").expect(200);
    expect(start.body.steps).toEqual([
      { key: "account", done: true },
      { key: "hotel", done: true },
      { key: "import", done: false },
    ]);
    const early = await agent.post("/api/onboarding/complete");
    expect(early.status).toBe(409);
    expect(early.body.steps).toEqual(["import"]);

    // El Excel trae dos tipos que el hotel aún no tiene: la IA los encuentra.
    const today = todayIn("Europe/Madrid");
    const csv = [
      "Huésped;Llegada;Salida;Tipo;Adultos;Niños;Total;Localizador",
      `Laura Gil;${addDays(today, 10)};${addDays(today, 12)};Doble;2;0;180,00;ANT-1`,
      `Pau Roig;${addDays(today, 20)};${addDays(today, 23)};Suite;2;1;540,00;ANT-2`,
    ].join("\n");
    const preview = async () =>
      (
        await agent
          .post("/api/ai/import/preview")
          .attach("file", Buffer.from(csv), "reservas.csv")
          .expect(200)
      ).body;
    const first = await preview();
    expect(first.rows).toHaveLength(0);
    expect(first.roomTypes).toEqual([
      { name: "Doble", known: false, reservations: 1, maxGuests: 2, roomNumbers: [] },
      { name: "Suite", known: false, reservations: 1, maxGuests: 3, roomNumbers: [] },
    ]);

    // El mini formulario: cuántas habitaciones de cada tipo y a qué precio.
    const types = {
      types: [
        { name: "Doble", rooms: 50, priceCents: 2500, maxOccupancy: 2 },
        { name: "Suite", rooms: 3, priceCents: 9000, maxOccupancy: 3 },
      ],
    };
    const created = await agent.post("/api/onboarding/room-types").send(types).expect(201);
    expect(created.body.counts).toMatchObject({ roomTypes: 2, rooms: 53, pricedTypes: 2 });
    const [doble, suite] = created.body.roomTypes;
    expect(doble).toMatchObject({ code: "DOB", name: "Doble", priced: true });
    expect(doble.rooms.at(0)).toBe("101");
    expect(suite).toMatchObject({ code: "SUI", rooms: ["151", "152", "153"] });
    // Creó la tarifa estándar porque no había ninguna, y un año de precios.
    const plans = await agent.get("/api/rate-plans").expect(200);
    expect(plans.body.map((plan: { code: string }) => plan.code)).toEqual(["STD"]);
    const prices = await db
      .select({ days: sql<number>`count(*)::int` })
      .from(dailyRates)
      .innerJoin(ratePlans, eq(ratePlans.id, dailyRates.ratePlanId))
      .where(eq(ratePlans.code, "STD"));
    expect(prices.at(0)?.days).toBeGreaterThanOrEqual(365 * 2);
    // Mandarlo dos veces no duplica: esos tipos ya existen.
    const again = await agent.post("/api/onboarding/room-types").send(types).expect(201);
    expect(again.body.counts).toMatchObject({ roomTypes: 2, rooms: 53 });

    // Ahora las filas encuentran su tipo, y se importan.
    const second = await preview();
    expect(second.roomTypes.every((type: { known: boolean }) => type.known)).toBe(true);
    expect(second.rows).toHaveLength(2);
    const imported = await agent.post("/api/ai/import").send({ rows: second.rows }).expect(200);
    expect(imported.body.created).toBe(2);

    const done = await agent.post("/api/onboarding/complete").expect(200);
    expect(done.body.completedAt).not.toBeNull();
    expect((await agent.get("/api/auth/me").expect(200)).body.hotel.onboarded).toBe(true);
  });

  it("un hotel sin reservas escribe sus tipos a mano y el paso 4 queda hecho", async () => {
    const agent = await signUp();
    const status = await agent
      .post("/api/onboarding/room-types")
      .send({ types: [{ name: "Doble estándar", rooms: 12, priceCents: 7000, maxOccupancy: 2 }] })
      .expect(201);
    expect(status.body.counts).toMatchObject({ roomTypes: 1, rooms: 12, reservations: 0 });
    expect(status.body.steps.find((step: { key: string }) => step.key === "import").done).toBe(
      true,
    );
  });

  it("una exportación tipo Mews entra entera: tipos, habitaciones, huéspedes y Planning", async () => {
    const agent = await signUp();
    const today = todayIn("Europe/Madrid");
    const day = (offset: number) => new Date(`${addDays(today, offset)}T00:00:00Z`);
    const workbook = new ExcelJS.Workbook();
    // Delante, la pestaña de filtros que pone Mews: la IA no debe confundirla.
    workbook.addWorksheet("Parameters").addRows([
      ["Report", "Reservation report"],
      ["Interval", "Next 30 days"],
    ]);
    workbook
      .addWorksheet("Reservations")
      .addRows([
        ["Reservation report — Hotel Mar"],
        [],
        [
          "Booking ID",
          "State",
          "Guest name",
          "Email",
          "Arrival",
          "Departure",
          "Space category",
          "Space",
          "Adults",
          "Total amount",
        ],
        [
          "M-1",
          "Confirmed",
          "Ana Prueba Gil",
          "ana@example.test",
          day(5),
          day(7),
          "Doble",
          "101",
          2,
          180,
        ],
        ["M-2", "Canceled", "Otro Cancelado", null, day(5), day(6), "Doble", "102", 1, 90],
        ["M-3", "Confirmed", "Luis Prueba", null, day(5), day(8), "Doble", "102", 2, 270],
        [
          "M-4",
          "Confirmed",
          "Ana Prueba Gil",
          "ana@example.test",
          day(20),
          day(22),
          "Suite",
          "201",
          2,
          400,
        ],
        ["Total", null, null, null, null, null, null, null, 7, 940],
      ]);
    const file = Buffer.from(await workbook.xlsx.writeBuffer());
    const preview = async () =>
      (await agent.post("/api/ai/import/preview").attach("file", file, "mews.xlsx").expect(200))
        .body;

    const first = await preview();
    expect(first.sheet).toEqual({ file: "mews.xlsx", name: "Reservations", headerLine: 3 });
    expect(first.otherSheets).toEqual(["Parameters"]);
    expect(first.mapping).toMatchObject({ status: "State", roomNumber: "Space" });
    // La cancelada y la fila de totales no cuentan para nada.
    expect(first.ignored).toEqual({ cancelled: 1, totals: 1 });
    expect(first.roomTypes).toEqual([
      { name: "Doble", known: false, reservations: 2, maxGuests: 2, roomNumbers: ["101", "102"] },
      { name: "Suite", known: false, reservations: 1, maxGuests: 2, roomNumbers: ["201"] },
    ]);

    // Las habitaciones nacen con los números del Excel; la que sobra sigue detrás.
    const created = await agent
      .post("/api/onboarding/room-types")
      .send({
        types: [
          { name: "Doble", rooms: 3, priceCents: 9000, maxOccupancy: 2, numbers: ["101", "102"] },
          { name: "Suite", rooms: 1, priceCents: 20000, maxOccupancy: 2, numbers: ["201"] },
        ],
      })
      .expect(201);
    expect(created.body.roomTypes.map((type: { rooms: string[] }) => type.rooms)).toEqual([
      ["101", "102", "103"],
      ["201"],
    ]);

    const second = await preview();
    expect(second.rows.map((row: { reference: string }) => row.reference)).toEqual([
      "M-1",
      "M-3",
      "M-4",
    ]);
    // Las filas recuerdan su línea en el Excel (la cabecera está en la 3).
    expect(second.rows.map((row: { line: number }) => row.line)).toEqual([4, 6, 7]);
    const imported = await agent.post("/api/ai/import").send({ rows: second.rows }).expect(200);
    expect(imported.body).toMatchObject({ created: 3, overbooked: [], failed: [] });

    // Cada reserva, en la habitación que tenía: así sale con su nombre en el Planning.
    const placed = await db.execute<{ ref: string; room: string | null }>(sql`
      select r.external_ref as ref, m.number as room from reservations r
      left join rooms m on m.id = r.room_id
      where r.external_ref like 'M-%' order by r.external_ref`);
    expect(placed.rows).toEqual([
      { ref: "M-1", room: "101" },
      { ref: "M-3", room: "102" },
      { ref: "M-4", room: "201" },
    ]);

    // Y cada titular, en Huéspedes: Ana repite (mismo email) y no se duplica.
    const guests = await agent.get("/api/guests").expect(200);
    expect(
      guests.body
        .map(
          (guest: { firstName: string; lastName1: string }) =>
            `${guest.firstName} ${guest.lastName1}`,
        )
        .sort(),
    ).toEqual(["Ana Prueba", "Luis Prueba"]);
    const ana = guests.body.find((guest: { firstName: string }) => guest.firstName === "Ana");
    expect(ana).toMatchObject({ lastName2: "Gil", nationality: null, stays: 2 });

    // Repetir la importación no duplica nada.
    const again = await agent.post("/api/ai/import").send({ rows: second.rows }).expect(200);
    expect(again.body).toMatchObject({ created: 0, skipped: 3 });
    expect((await agent.get("/api/guests").expect(200)).body).toHaveLength(2);
  });

  it("tres archivos a la vez: reservas, huéspedes y habitaciones, cada uno en su sitio", async () => {
    const agent = await signUp();
    const arrival = addDays(todayIn("Europe/Madrid"), 15);
    const files = {
      "reservas.csv": [
        "Localizador;Huésped;Llegada;Salida;Tipo;Adultos;Total",
        `T-1;Ana Prueba;${arrival};${addDays(arrival, 2)};Doble;2;180`,
        `T-2;Luis Prueba;${arrival};${addDays(arrival, 3)};Doble;1;270`,
      ],
      "huespedes.csv": [
        "Localizador;Nombre;Apellidos;Tipo de documento;Documento;Nacionalidad;Nacimiento;Ciudad",
        "T-1;Ana;Prueba;DNI;12345678Z;España;1985-04-12;Madrid",
      ],
      "habitaciones.csv": ["Número;Tipo;Planta", "11;Doble;1", "12;Doble;1", "21;Ático;2"],
    };
    const preview = async () => {
      const call = agent.post("/api/ai/import/preview");
      for (const [name, lines] of Object.entries(files))
        call.attach("files", Buffer.from(lines.join("\n")), name);
      return (await call.expect(200)).body;
    };

    const first = await preview();
    expect(first.sheet.file).toBe("reservas.csv");
    expect(first.guestsSheet).toMatchObject({ file: "huespedes.csv", matched: 0 });
    expect(first.roomsSheet).toMatchObject({ file: "habitaciones.csv", rooms: 3 });
    expect(first.otherSheets).toEqual([]);
    // El Ático no tiene reservas, pero existe: también sale para crearlo.
    expect(first.roomTypes).toEqual([
      { name: "Doble", known: false, reservations: 2, maxGuests: 2, roomNumbers: ["11", "12"] },
      { name: "Ático", known: false, reservations: 0, maxGuests: 2, roomNumbers: ["21"] },
    ]);
    await agent
      .post("/api/onboarding/room-types")
      .send({
        types: [
          { name: "Doble", rooms: 2, priceCents: 9000, maxOccupancy: 2, numbers: ["11", "12"] },
          { name: "Ático", rooms: 1, priceCents: 15000, maxOccupancy: 2, numbers: ["21"] },
        ],
      })
      .expect(201);

    const second = await preview();
    expect(second.guestsSheet.matched).toBe(1);
    await agent.post("/api/ai/import").send({ rows: second.rows }).expect(200);
    const guests = await agent.get("/api/guests").expect(200);
    const ana = guests.body.find((guest: { firstName: string }) => guest.firstName === "Ana");
    expect(ana).toMatchObject({
      documentType: "dni",
      documentNumber: "12345678Z",
      nationality: "ESP",
    });
    const placed = await db.execute<{ ref: string; room: string }>(sql`
      select r.external_ref as ref, m.number as room from reservations r
      join rooms m on m.id = r.room_id where r.external_ref like 'T-%' order by r.external_ref`);
    expect(placed.rows).toEqual([
      { ref: "T-1", room: "11" },
      { ref: "T-2", room: "12" },
    ]);
  });

  it("reimportar y revisar: compara con lo de aquí y aplica solo lo elegido", async () => {
    const agent = await signUp();
    await agent
      .post("/api/onboarding/room-types")
      .send({ types: [{ name: "Doble", rooms: 4, priceCents: 9000, maxOccupancy: 2 }] })
      .expect(201);
    const day = (offset: number) => addDays(todayIn("Europe/Madrid"), offset);
    const header = "Localizador;Estado;Huésped;Llegada;Salida;Tipo;Habitación;Adultos;Total";
    const file = (lines: string[]) => Buffer.from([header, ...lines].join("\n"));
    const first = await agent
      .post("/api/ai/import/preview")
      .attach(
        "files",
        file([
          `C-1;Confirmada;Ana Prueba;${day(10)};${day(12)};Doble;101;2;180`,
          `C-2;Confirmada;Luis Prueba;${day(11)};${day(13)};Doble;102;2;180`,
          `C-3;Confirmada;Eva Prueba;${day(12)};${day(14)};Doble;103;1;150`,
        ]),
        "antes.csv",
      )
      .expect(200);
    await agent.post("/api/ai/import").send({ rows: first.body.rows }).expect(200);

    // La exportación de hoy: C-1 cambió, C-2 se canceló, C-3 ya no está, C-4 es nueva y trae
    // una habitación que aquí no existe.
    const today = file([
      `C-1;Confirmada;Ana Prueba;${day(10)};${day(13)};Doble;101;2;270`,
      `C-2;Cancelada;Luis Prueba;${day(11)};${day(13)};Doble;102;2;180`,
      `C-4;Confirmada;Nora Prueba;${day(15)};${day(16)};Doble;301;1;90`,
    ]);
    const { body: check } = await agent
      .post("/api/ai/import/check")
      .attach("files", today, "hoy.csv")
      .expect(200);
    expect(check.rooms.missing).toEqual([
      expect.objectContaining({ number: "301", type: "Doble" }),
    ]);
    expect(check.reservations).toMatchObject({ created: 1, same: 0 });
    expect(check.reservations.changed).toHaveLength(1);
    expect(check.reservations.changed[0]).toMatchObject({ reference: "C-1" });
    expect(check.reservations.changed[0].changes).toEqual([
      { field: "checkOut", system: day(12), file: day(13) },
      { field: "totalCents", system: "18000", file: "27000" },
    ]);
    expect(
      check.reservations.cancelled.map((item: { reference: string }) => item.reference),
    ).toEqual(["C-2"]);
    expect(
      check.reservations.notInFile.map((item: { reference: string }) => item.reference),
    ).toEqual(["C-3"]);
    // Revisar no cambia nada.
    const untouched = await db.execute<{ status: string }>(
      sql`select status from reservations where external_ref = 'C-2'`,
    );
    expect(untouched.rows[0]?.status).toBe("confirmed");

    const { body: applied } = await agent
      .post("/api/ai/import/apply")
      .send({
        rows: check.preview.rows,
        update: check.reservations.changed.map((item: { id: string }) => item.id),
        cancel: check.reservations.cancelled.map((item: { id: string }) => item.id),
        createRooms: check.rooms.missing.map(
          ({ number, roomTypeId }: { number: string; roomTypeId: string }) => ({
            number,
            roomTypeId,
          }),
        ),
      })
      .expect(200);
    expect(applied).toMatchObject({ roomsCreated: 1, updated: 1, cancelled: 1, failed: [] });
    expect(applied.import).toMatchObject({ created: 1 });
    const after = await db.execute<{
      ref: string;
      status: string;
      check_out: string;
      total: number;
      room: string | null;
    }>(sql`
      select r.external_ref as ref, r.status, r.check_out, r.total_cents as total, m.number as room
      from reservations r left join rooms m on m.id = r.room_id
      where r.external_ref like 'C-%' order by r.external_ref`);
    expect(after.rows).toEqual([
      { ref: "C-1", status: "confirmed", check_out: day(13), total: 27000, room: "101" },
      {
        ref: "C-2",
        status: "cancelled",
        check_out: day(13),
        total: 18000,
        room: expect.anything(),
      },
      { ref: "C-3", status: "confirmed", check_out: day(14), total: 15000, room: "103" },
      { ref: "C-4", status: "confirmed", check_out: day(16), total: 9000, room: "301" },
    ]);

    // Revisar otra vez: ya todo cuadra.
    const again = await agent
      .post("/api/ai/import/check")
      .attach("files", today, "hoy.csv")
      .expect(200);
    expect(again.body.reservations).toMatchObject({
      created: 0,
      same: 2,
      changed: [],
      cancelled: [],
    });
    expect(again.body.rooms.missing).toEqual([]);
  });

  it("los precios del archivo llenan las noches sin tarifa, también las ya pasadas", async () => {
    const agent = await signUp();
    await agent
      .post("/api/onboarding/room-types")
      .send({ types: [{ name: "Doble", rooms: 2, priceCents: 9000, maxOccupancy: 2 }] })
      .expect(201);
    const day = (offset: number) => addDays(todayIn("Europe/Madrid"), offset);
    const csv = [
      "Localizador;Huésped;Llegada;Salida;Tipo;Adultos;Total",
      // Llegó hace tres días: esas noches no tenían precio en el calendario.
      `P-1;Laura Prueba;${day(-3)};${day(2)};Doble;2;500`,
    ].join("\n");
    const { body } = await agent
      .post("/api/ai/import/preview")
      .attach("files", Buffer.from(csv), "precios.csv")
      .expect(200);
    await agent.post("/api/ai/import").send({ rows: body.rows }).expect(200);
    const prices = await db.execute<{ date: string; amount: number }>(sql`
      select date::text, amount_cents as amount from daily_rates
      where date between ${day(-3)} and ${day(1)}
        and room_type_id = (select room_type_id from reservations where external_ref = 'P-1')
      order by date`);
    expect(prices.rows).toEqual([
      { date: day(-3), amount: 10000 },
      { date: day(-2), amount: 10000 },
      { date: day(-1), amount: 10000 },
      // Desde hoy ya había precio (el del tipo): no se pisa.
      { date: day(0), amount: 9000 },
      { date: day(1), amount: 9000 },
    ]);
    // La Bienvenida cuenta el estado general: la importación ya le dio habitación y huésped.
    const { body: status } = await agent.get("/api/onboarding").expect(200);
    expect(status.counts).toMatchObject({
      roomTypes: 1,
      rooms: 2,
      reservations: 1,
      guests: 1,
      withoutRoom: 0,
      unpricedTypes: 0,
    });
    // Y acortarla ya no falla por falta de precio.
    const [row] = (
      await db.execute<{ id: string }>(sql`select id from reservations where external_ref = 'P-1'`)
    ).rows;
    await agent
      .post(`/api/reservations/${row?.id}/move`)
      .send({ checkOut: day(1) })
      .expect(200);
  });

  it("importar otra vez completa lo que faltaba: habitación y huésped", async () => {
    const agent = await signUp();
    await agent
      .post("/api/onboarding/room-types")
      .send({ types: [{ name: "Doble", rooms: 2, priceCents: 9000, maxOccupancy: 2 }] })
      .expect(201);
    const template = readFileSync(
      fileURLToPath(new URL("../../web/public/plantilla-reservas.csv", import.meta.url)),
      "utf8",
    ).trim();
    const arrival = addDays(todayIn("Europe/Madrid"), 30);
    const file = Buffer.from(
      [template, `Eva Prueba;${arrival};${addDays(arrival, 2)};Doble;2;0;180;;;directa;V-1;`].join(
        "\n",
      ),
    );
    const { body } = await agent
      .post("/api/ai/import/preview")
      .attach("file", file, "plantilla.csv")
      .expect(200);
    await agent.post("/api/ai/import").send({ rows: body.rows }).expect(200);
    // Como quedaron las importadas antes de este cambio: sin habitación y sin ficha.
    await db.execute(sql`update reservations set room_id = null where external_ref = 'V-1'`);
    await db.execute(sql`delete from reservation_guests`);
    await db.execute(sql`delete from guests`);

    const again = await agent.post("/api/ai/import").send({ rows: body.rows }).expect(200);
    expect(again.body).toMatchObject({ created: 0, skipped: 1 });
    const [row] = (
      await db.execute<{ room: string | null; guest: string | null }>(sql`
        select m.number as room, g.first_name as guest from reservations r
        left join rooms m on m.id = r.room_id
        left join reservation_guests rg on rg.reservation_id = r.id
        left join guests g on g.id = rg.guest_id
        where r.external_ref = 'V-1'`)
    ).rows;
    expect(row).toEqual({ room: "101", guest: "Eva" });
  });

  it("sin IA, nuestra plantilla sí se lee: ya sabemos qué es cada columna", async () => {
    const agent = await signUp();
    // La plantilla de verdad, la que se descarga la web, con dos reservas debajo.
    const template = readFileSync(
      fileURLToPath(new URL("../../web/public/plantilla-reservas.csv", import.meta.url)),
      "utf8",
    ).trim();
    const arrival = addDays(todayIn("Europe/Madrid"), 40);
    const departure = addDays(arrival, 2);
    const file = [
      template,
      `Ana Prueba;${arrival};${departure};Doble;2;0;"190,00";ana@example.test;;Booking.com;R-1;`,
      `Luis Prueba;${arrival};${departure};Suite;2;1;320;;;directa;R-2;Cuna`,
    ].join("\n");
    const response = await agent
      .post("/api/ai/import/preview")
      .attach("file", Buffer.from(file), "plantilla-reservas.csv")
      .expect(200);
    expect(response.body.mapping).toMatchObject({
      guestName: "Huésped",
      checkIn: "Llegada",
      totalCents: "Total",
      reference: "Localizador",
    });
    // Los tipos aún no existen: el asistente pide sus habitaciones y su precio.
    expect(response.body.roomTypes.map((type: { name: string }) => type.name)).toEqual([
      "Doble",
      "Suite",
    ]);
  });

  it("solo dirección usa el asistente", async () => {
    const reception = request.agent(app.getHttpServer());
    await reception
      .post("/api/auth/login")
      .send({ email: "recepcion@samplecolibri.test", password: TEST_PASSWORD })
      .expect(204);
    await reception.get("/api/onboarding").expect(403);
  });

  it("la app, dentro de un hotel, no puede leer los enlaces de alta", async () => {
    await invite();
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql.raw(`set local role ${APP_ROLE}`));
        await tx.select().from(hotelInvitations);
      }),
    ).rejects.toMatchObject({ cause: { code: "42501" } }); // insufficient_privilege
  });
});
