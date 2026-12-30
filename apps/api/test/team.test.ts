import type { INestApplication } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../src/db/client.js";
import { memberships, users } from "../src/db/schema.js";
import { MAIL_CLIENT } from "../src/mail/mailClient.js";
import { TEST_PASSWORD } from "./fixtures.js";
import type { SimulatedMailClient } from "./simulators/mail.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

// contraseña de prueba de este test.
const NEW_PASSWORD = "otra-contraseña-larga-de-prueba";
const OWNER = "direccion@samplecolibri.test";

const tokenIn = (text: string) => /\/alta#([A-Za-z0-9_-]{43})/.exec(text)?.[1] ?? "";

describe("el equipo de un hotel: invitar, cambiar el rol y quitar el acceso", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
  let mail: SimulatedMailClient;

  beforeAll(async () => {
    app = await createTestApp();
    ({ pool, db } = createTestDatabase());
    mail = app.get(MAIL_CLIENT);
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  beforeEach(async () => {
    await resetDatabase(db);
    mail.outbox.length = 0;
  });

  const userId = async (email: string) => {
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    return user?.id ?? "";
  };

  it("solo dirección gestiona el equipo", async () => {
    const reception = await loginAs(app, "recepcion@samplecolibri.test");
    await reception.get("/api/team").expect(403);
    await reception
      .post("/api/team/invitations")
      .send({ email: "x@y.test", role: "owner" })
      .expect(403);
  });

  it("invitar a alguien nuevo: correo, enlace de equipo y entra con el rol elegido", async () => {
    const owner = await loginAs(app, OWNER);
    const team = await owner.get("/api/team").expect(200);
    expect(team.body.members.find((member: { you: boolean }) => member.you).email).toBe(OWNER);

    await owner
      .post("/api/team/invitations")
      .send({ email: "Nuria@SampleColibri.test", role: "reception" })
      .expect(201);
    const [sent] = mail.outbox;
    expect(sent?.to).toBe("nuria@samplecolibri.test");
    expect(sent?.text).toContain("Marta Ruiz te invita al equipo de sample_colibri");
    const token = tokenIn(sent?.text ?? "");

    const server = request(app.getHttpServer());
    const check = await server.post("/api/signup/check").send({ token }).expect(200);
    expect(check.body).toMatchObject({
      kind: "team",
      role: "reception",
      hotelName: "sample_colibri",
      jobTitle: null,
      existingAccount: false,
    });
    // Un enlace de equipo no crea hoteles.
    await server
      .post("/api/signup")
      .send({
        token,
        name: "Nuria Gil",
        password: NEW_PASSWORD,
        hotel: {
          name: "Otro",
          legalName: "Otro SL",
          taxId: "B12345674",
          address: "Calle 1, Madrid",
        },
      })
      .expect(404);

    const agent = request.agent(app.getHttpServer());
    await agent
      .post("/api/signup/join")
      .send({ token, name: "Nuria Gil", password: NEW_PASSWORD })
      .expect(204);
    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body).toMatchObject({ role: "reception", hotel: { name: "sample_colibri" } });
    await server.post("/api/signup/join").send({ token, password: NEW_PASSWORD }).expect(410);

    const after = await owner.get("/api/team").expect(200);
    expect(after.body.invitations).toHaveLength(0);
    expect(after.body.members.map((member: { email: string }) => member.email)).toContain(
      "nuria@samplecolibri.test",
    );
  });

  it("no se invita a quien ya está, ni dos veces al mismo email", async () => {
    const owner = await loginAs(app, OWNER);
    const member = await owner
      .post("/api/team/invitations")
      .send({ email: "limpieza@samplecolibri.test", role: "reception" })
      .expect(409);
    expect(member.body.code).toBe("alreadyMember");
    await owner
      .post("/api/team/invitations")
      .send({ email: "nuria@x.test", role: "housekeeping" })
      .expect(201);
    const twice = await owner
      .post("/api/team/invitations")
      .send({ email: "nuria@x.test", role: "reception" })
      .expect(409);
    expect(twice.body.code).toBe("invitationPending");
  });

  it("quien ya tiene cuenta en otro hotel se une con su contraseña de siempre", async () => {
    const owner = await loginAs(app, OWNER);
    await owner
      .post("/api/team/invitations")
      .send({ email: "direccion@hostalsol.test", role: "housekeeping" })
      .expect(201);
    const token = tokenIn(mail.outbox[0]?.text ?? "");
    const server = request(app.getHttpServer());
    expect((await server.post("/api/signup/check").send({ token })).body.existingAccount).toBe(
      true,
    );
    await server
      .post("/api/signup/join")
      .send({ token, password: "no-es-la-suya-1234" })
      .expect(401);
    await server.post("/api/signup/join").send({ token, password: TEST_PASSWORD }).expect(204);
    const [row] = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, await userId("direccion@hostalsol.test")),
          eq(memberships.role, "housekeeping"),
        ),
      );
    expect(row?.role).toBe("housekeeping");
  });

  it("cambiar el rol y quitar el acceso: la sesión de esa persona deja de valer al momento", async () => {
    const owner = await loginAs(app, OWNER);
    const housekeeping = await loginAs(app, "limpieza@samplecolibri.test");
    const rosa = await userId("limpieza@samplecolibri.test");

    await owner.patch(`/api/team/members/${rosa}`).send({ role: "reception" }).expect(204);
    expect((await housekeeping.get("/api/auth/me").expect(200)).body.role).toBe("reception");

    const self = await owner
      .patch(`/api/team/members/${await userId(OWNER)}`)
      .send({ role: "reception" });
    expect(self.status).toBe(409);
    expect(self.body.code).toBe("cannotChangeSelf");
    await owner.delete(`/api/team/members/${await userId(OWNER)}`).expect(409);

    await owner.delete(`/api/team/members/${rosa}`).expect(204);
    await housekeeping.get("/api/auth/me").expect(401);
    await owner.delete(`/api/team/members/${rosa}`).expect(404);
  });

  it("un hotel no toca las invitaciones ni el equipo de otro", async () => {
    const owner = await loginAs(app, OWNER);
    const created = await owner
      .post("/api/team/invitations")
      .send({ email: "nuria@x.test", role: "reception" })
      .expect(201);
    const other = await loginAs(app, "direccion@hostalsol.test");
    await other.delete(`/api/team/invitations/${created.body.id}`).expect(404);
    await other.post(`/api/team/invitations/${created.body.id}/resend`).expect(404);
    await other
      .delete(`/api/team/members/${await userId("limpieza@samplecolibri.test")}`)
      .expect(404);
    expect((await other.get("/api/team").expect(200)).body.invitations).toHaveLength(0);

    await owner.post(`/api/team/invitations/${created.body.id}/resend`).expect(200);
    expect(mail.outbox).toHaveLength(2);
    await owner.delete(`/api/team/invitations/${created.body.id}`).expect(204);
  });
});
