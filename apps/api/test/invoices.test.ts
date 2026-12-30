import { addDays, SIMPLIFIED_LIMIT_CENTS, todayIn } from "@hostaria/shared";
import type { INestApplication } from "@nestjs/common";
import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
import type pg from "pg";
import type TestAgent from "supertest/lib/agent.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { withHotel } from "../src/db/hotelScope.js";
import { hotels, invoiceCounters, invoices, reservations } from "../src/db/schema.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

const today = todayIn("Europe/Madrid");
const year = Number(today.slice(0, 4));

const RECIPIENT = {
  name: "Viajes Ejemplo S.L.",
  taxId: "b12345678",
  address: "Calle Falsa 123, 28001 Madrid",
  country: "es",
};

describe("facturas", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let owner: TestAgent;
  let reception: TestAgent;
  let colibri: string;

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
  });

  /** Reservas futuras confirmadas (sin factura), baratas (≤ 400 €) o caras. */
  const bookings = (count: number, cheap: boolean) =>
    db
      .select({ id: reservations.id, totalCents: reservations.totalCents })
      .from(reservations)
      .where(
        and(
          eq(reservations.hotelId, colibri),
          eq(reservations.status, "confirmed"),
          gt(reservations.checkIn, addDays(today, 2)),
          cheap
            ? lte(reservations.totalCents, SIMPLIFIED_LIMIT_CENTS)
            : gt(reservations.totalCents, SIMPLIFIED_LIMIT_CENTS),
        ),
      )
      .orderBy(asc(reservations.checkIn))
      .limit(count);

  const lastNumber = async (series: string) => {
    const [counter] = await db
      .select({ last: invoiceCounters.lastNumber })
      .from(invoiceCounters)
      .where(
        and(
          eq(invoiceCounters.hotelId, colibri),
          eq(invoiceCounters.series, series),
          eq(invoiceCounters.year, year),
        ),
      );
    return counter?.last ?? 0;
  };

  const code = (series: string, number: number) =>
    `${series}${year}-${String(number).padStart(4, "0")}`;

  it("las facturas emitidas salen numeradas sin huecos y todas en el libro", async () => {
    for (const booking of await bookings(3, true)) {
      await reception
        .post(`/api/reservations/${booking.id}/invoices`)
        .send({ kind: "simplified" })
        .expect(201);
    }
    const rows = await db
      .select({ series: invoices.series, year: invoices.year, number: invoices.number })
      .from(invoices)
      .where(eq(invoices.hotelId, colibri))
      .orderBy(asc(invoices.series), asc(invoices.year), asc(invoices.number));
    expect(rows.length).toBeGreaterThan(0);
    for (const [index, row] of rows.entries()) {
      const previous = rows[index - 1];
      if (previous && previous.series === row.series && previous.year === row.year) {
        expect(row.number).toBe(previous.number + 1);
      }
    }
    const list = await reception
      .get("/api/invoices")
      .query({ from: addDays(today, -400), to: today })
      .expect(200);
    expect(list.body).toHaveLength(rows.length);
  });

  it("emite una simplificada: base + IVA del 10 % = total, y no deja facturar dos veces", async () => {
    const [booking] = await bookings(1, true);
    if (!booking) throw new Error("El seed no tiene reservas baratas");
    const before = await lastNumber("S");

    const state = await reception.get(`/api/reservations/${booking.id}/invoices`).expect(200);
    expect(state.body).toMatchObject({
      invoices: [],
      pendingCents: booking.totalCents,
      simplifiedAllowed: true,
    });

    const issued = await reception
      .post(`/api/reservations/${booking.id}/invoices`)
      .send({ kind: "simplified" })
      .expect(201);
    expect(issued.body).toMatchObject({
      code: code("S", before + 1),
      kind: "simplified",
      issueDate: today,
      recipient: null,
      totalCents: booking.totalCents,
      issuer: { name: "Sample Colibri S.L.", taxId: "B00000001" },
    });
    expect(issued.body.baseCents + issued.body.taxCents).toBe(booking.totalCents);
    expect(issued.body.baseCents).toBe(Math.round(booking.totalCents / 1.1));
    expect(issued.body.taxes).toEqual([
      { rateBp: 1000, baseCents: issued.body.baseCents, taxCents: issued.body.taxCents },
    ]);
    const linesTotal = issued.body.lines.reduce(
      (sum: number, line: { totalCents: number }) => sum + line.totalCents,
      0,
    );
    expect(linesTotal).toBe(booking.totalCents);

    const again = await reception
      .post(`/api/reservations/${booking.id}/invoices`)
      .send({ kind: "simplified" })
      .expect(409);
    expect(again.body.code).toBe("alreadyInvoiced");
  });

  it("por encima de 400 € exige completa, con destinatario y el domicilio del hotel", async () => {
    const [booking] = await bookings(1, false);
    if (!booking) throw new Error("El seed no tiene reservas caras");
    const url = `/api/reservations/${booking.id}/invoices`;

    const state = await reception.get(url).expect(200);
    expect(state.body.simplifiedAllowed).toBe(false);
    const limit = await reception.post(url).send({ kind: "simplified" }).expect(422);
    expect(limit.body).toMatchObject({ code: "simplifiedLimit", limitCents: 40_000 });
    await reception.post(url).send({ kind: "complete" }).expect(400);

    await db.update(hotels).set({ address: "" }).where(eq(hotels.id, colibri));
    const noAddress = await reception
      .post(url)
      .send({ kind: "complete", recipient: RECIPIENT })
      .expect(409);
    expect(noAddress.body.code).toBe("hotelAddressMissing");

    await owner.patch("/api/hotel").send({ address: "Calle Nueva 1, 28012 Madrid" }).expect(200);
    const before = await lastNumber("F");
    const issued = await reception
      .post(url)
      .send({ kind: "complete", recipient: RECIPIENT })
      .expect(201);
    expect(issued.body).toMatchObject({
      code: code("F", before + 1),
      kind: "complete",
      issuer: { address: "Calle Nueva 1, 28012 Madrid" },
      recipient: { name: "Viajes Ejemplo S.L.", taxId: "B12345678", country: "ES" },
    });

    // Foto fija: cambiar el domicilio del hotel no cambia la factura ya emitida.
    await owner.patch("/api/hotel").send({ address: "Otra Calle 2, 28013 Madrid" }).expect(200);
    const read = await reception.get(`/api/invoices/${issued.body.id}`).expect(200);
    expect(read.body.issuer.address).toBe("Calle Nueva 1, 28012 Madrid");
  });

  it("20 facturas a la vez salen con 20 números seguidos, sin huecos ni repetidos", async () => {
    const list = await bookings(20, true);
    expect(list).toHaveLength(20);
    const before = await lastNumber("S");
    const responses = await Promise.all(
      list.map((booking) =>
        reception.post(`/api/reservations/${booking.id}/invoices`).send({ kind: "simplified" }),
      ),
    );
    expect(responses.map((response) => response.status)).toEqual(Array(20).fill(201));
    const codes = responses.map((response) => response.body.code as string).sort();
    expect(codes).toEqual(Array.from({ length: 20 }, (_, index) => code("S", before + index + 1)));
  });

  it("cinco clics a la vez sobre la misma reserva dejan una sola factura", async () => {
    const [booking] = await bookings(1, true);
    if (!booking) throw new Error("El seed no tiene reservas baratas");
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        reception.post(`/api/reservations/${booking.id}/invoices`).send({ kind: "simplified" }),
      ),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409, 409, 409, 409]);
  });

  it("un número consumido en una transacción que falla no se pierde", async () => {
    const [booking] = await bookings(1, true);
    if (!booking) throw new Error("El seed no tiene reservas baratas");
    const before = await lastNumber("S");
    // El mismo incremento que hace el servicio, y luego un error: el rollback lo deshace.
    await expect(
      withHotel(db, colibri, async (tx) => {
        await tx.execute(
          sql`insert into invoice_counters (hotel_id, series, year, last_number)
              values (${colibri}, 'S', ${year}, 1)
              on conflict (hotel_id, series, year)
              do update set last_number = invoice_counters.last_number + 1`,
        );
        throw new Error("algo falla después de numerar");
      }),
    ).rejects.toThrow("algo falla");
    const issued = await reception
      .post(`/api/reservations/${booking.id}/invoices`)
      .send({ kind: "simplified" })
      .expect(201);
    expect(issued.body.code).toBe(code("S", before + 1));
  });

  it("rectificar: solo dirección, en negativo, una vez, y después se puede volver a facturar", async () => {
    const [booking] = await bookings(1, true);
    if (!booking) throw new Error("El seed no tiene reservas baratas");
    const url = `/api/reservations/${booking.id}/invoices`;
    const original = await reception.post(url).send({ kind: "simplified" }).expect(201);
    const rectifyUrl = `/api/invoices/${original.body.id}/rectify`;

    await reception.post(rectifyUrl).send({ reason: "Datos del cliente" }).expect(403);
    await owner.post(rectifyUrl).send({ reason: "" }).expect(400);
    const before = await lastNumber("R");
    const rectifying = await owner
      .post(rectifyUrl)
      .send({ reason: "El cliente pide factura completa" })
      .expect(201);
    expect(rectifying.body).toMatchObject({
      code: code("R", before + 1),
      kind: "rectifying",
      totalCents: -booking.totalCents,
      rectifies: { id: original.body.id, code: original.body.code },
      reason: "El cliente pide factura completa",
    });
    expect(rectifying.body.baseCents + rectifying.body.taxCents).toBe(-booking.totalCents);

    const read = await reception.get(`/api/invoices/${original.body.id}`).expect(200);
    expect(read.body.rectifiedBy).toEqual({
      id: rectifying.body.id,
      code: rectifying.body.code,
    });
    const twice = await owner.post(rectifyUrl).send({ reason: "Otra vez" }).expect(409);
    expect(twice.body.code).toBe("alreadyRectified");
    const ofRectifying = await owner
      .post(`/api/invoices/${rectifying.body.id}/rectify`)
      .send({ reason: "Por probar" })
      .expect(409);
    expect(ofRectifying.body.code).toBe("notRectifiable");

    const state = await reception.get(url).expect(200);
    expect(state.body.pendingCents).toBe(booking.totalCents);
    expect(state.body.invoices).toHaveLength(2);
    await reception.post(url).send({ kind: "complete", recipient: RECIPIENT }).expect(201);
  });

  it("una reserva cancelada no se factura desde aquí", async () => {
    const [booking] = await bookings(1, true);
    if (!booking) throw new Error("El seed no tiene reservas baratas");
    await owner.post(`/api/reservations/${booking.id}/cancel`).expect(200);
    const response = await reception
      .post(`/api/reservations/${booking.id}/invoices`)
      .send({ kind: "simplified" })
      .expect(409);
    expect(response.body.code).toBe("notInvoiceable");
  });

  it("el PDF sale del servidor y el CSV de la gestoría se abre en Excel", async () => {
    const [booking] = await bookings(1, true);
    if (!booking) throw new Error("El seed no tiene reservas baratas");
    const issued = await reception
      .post(`/api/reservations/${booking.id}/invoices`)
      .send({ kind: "simplified" })
      .expect(201);
    await owner.post(`/api/invoices/${issued.body.id}/rectify`).send({ reason: "Error" });

    const pdf = await reception
      .get(`/api/invoices/${issued.body.id}/pdf`)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(pdf.headers["content-type"]).toBe("application/pdf");
    expect(pdf.headers["content-disposition"]).toContain(`${issued.body.code}.pdf`);
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");

    const csv = await reception
      .get("/api/invoices/export")
      .query({ from: today, to: today })
      .expect(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    const text = csv.text;
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.trim().split("\r\n");
    expect(lines[0]).toContain("Fecha;Factura;Tipo;Rectifica a");
    const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
    expect(lines.some((line) => line.includes(`${issued.body.code};Simplificada`))).toBe(true);
    expect(
      lines.some(
        (line) =>
          line.includes(`;Rectificativa;${issued.body.code};`) &&
          line.endsWith(`;-${euros(booking.totalCents)}`),
      ),
    ).toBe(true);
  });

  it("una factura emitida no se cambia ni se borra, ni por error del código", async () => {
    const [booking] = await bookings(1, true);
    if (!booking) throw new Error("El seed no tiene reservas baratas");
    const issued = await reception
      .post(`/api/reservations/${booking.id}/invoices`)
      .send({ kind: "simplified" })
      .expect(201);
    await expect(
      withHotel(db, colibri, (tx) =>
        tx.execute(sql`update invoices set total_cents = 1 where id = ${issued.body.id}`),
      ),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(
      withHotel(db, colibri, (tx) => tx.execute(sql`delete from invoice_lines`)),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  it("limpieza no ve facturas y otro hotel no ve las del vecino", async () => {
    const [booking] = await bookings(1, true);
    if (!booking) throw new Error("El seed no tiene reservas baratas");
    const issued = await reception
      .post(`/api/reservations/${booking.id}/invoices`)
      .send({ kind: "simplified" })
      .expect(201);
    const housekeeping = await loginAs(app, "limpieza@samplecolibri.test");
    await housekeeping.get(`/api/invoices/${issued.body.id}`).expect(403);
    const sol = await loginAs(app, "direccion@hostalsol.test");
    await sol.get(`/api/invoices/${issued.body.id}`).expect(404);
    await sol.get(`/api/invoices/${issued.body.id}/pdf`).expect(404);
    await sol.post(`/api/invoices/${issued.body.id}/rectify`).send({ reason: "Ajeno" }).expect(404);
  });
});
