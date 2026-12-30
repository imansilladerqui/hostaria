import type { INestApplication } from "@nestjs/common";
import { sql } from "drizzle-orm";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashPassword } from "../src/auth/password.js";
import type { Database } from "../src/db/client.js";
import { APP_ROLE, withHotel } from "../src/db/hotelScope.js";
import {
  accessRequests,
  hotels,
  platformAdmins,
  platformEvents,
  platformSettings,
  supportAccesses,
  users,
} from "../src/db/schema.js";
import { MAIL_CLIENT } from "../src/mail/mailClient.js";
import { hotelInviteMail, teamInviteMail } from "../src/onboarding/invitationMail.js";
import { TEST_PASSWORD } from "./fixtures.js";
import type { SimulatedMailClient } from "./simulators/mail.js";
import { createTestApp, createTestDatabase, loginAs, resetDatabase } from "./testApp.js";

const ADMIN = "direccion@samplecolibri.test";
const DAY_MS = 24 * 60 * 60 * 1000;

/** El token del último correo: lo que haría la persona al pulsar el botón. */
const tokenIn = (text: string) => /\/alta#([A-Za-z0-9_-]{43})/.exec(text)?.[1] ?? "";

describe("consola de la plataforma: invitar hoteles, verlos y ajustar la plataforma", () => {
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
    await db
      .update(platformSettings)
      .set({ invitationTtlDays: 7, announcement: "", inviteMessage: "" });
    mail.outbox.length = 0;
    mail.failing = false;
  });

  it("solo el equipo de la plataforma la ve: a los demás ni les consta (404)", async () => {
    // Dirección de otro hotel: dirigir un hotel no te hace admin.
    const owner = await loginAs(app, "direccion@hostalsol.test");
    await owner.get("/api/platform/invitations").expect(404);
    await owner.put("/api/platform/settings").send({}).expect(404);
    const reception = await loginAs(app, "recepcion@samplecolibri.test");
    await reception.get("/api/platform/hotels").expect(404);
    await request(app.getHttpServer()).get("/api/platform/hotels").expect(401);

    const admin = await loginAs(app, ADMIN);
    const me = await admin.get("/api/auth/me").expect(200);
    expect(me.body.platformAdmin).toBe(true);
    expect((await owner.get("/api/auth/me").expect(200)).body.platformAdmin).toBe(false);
  });

  it("invitar manda el correo con el enlace, y el enlace da de alta el hotel", async () => {
    const admin = await loginAs(app, ADMIN);
    const created = await admin
      .post("/api/platform/invitations")
      .send({
        email: "Ana@HotelMar.test",
        jobTitle: "manager",
        hotelName: "Hotel Mar",
        note: "feria",
      })
      .expect(201);
    expect(created.body.link).toMatch(/\/alta#[A-Za-z0-9_-]{43}$/);

    const [sent] = mail.outbox;
    expect(sent?.to).toBe("ana@hotelmar.test");
    expect(sent?.subject).toContain("alta");
    const token = tokenIn(sent?.text ?? "");
    expect(created.body.link.endsWith(token)).toBe(true);

    const check = await request(app.getHttpServer()).post("/api/signup/check").send({ token });
    expect(check.body).toMatchObject({ kind: "hotel", jobTitle: "manager", role: "owner" });

    // Un segundo enlace para el mismo email, mientras el primero vale: mejor reenviar.
    const again = await admin
      .post("/api/platform/invitations")
      .send({ email: "ana@hotelmar.test", jobTitle: "owner" })
      .expect(409);
    expect(again.body.code).toBe("invitationPending");

    const list = await admin.get("/api/platform/invitations").expect(200);
    expect(list.body[0]).toMatchObject({
      email: "ana@hotelmar.test",
      status: "pending",
      note: "feria",
    });
  });

  it("reenviar crea un enlace nuevo y el viejo deja de valer; anular lo borra", async () => {
    const admin = await loginAs(app, ADMIN);
    const created = await admin
      .post("/api/platform/invitations")
      .send({ email: "ana@hotelmar.test", jobTitle: "owner" })
      .expect(201);
    const oldToken = tokenIn(mail.outbox[0]?.text ?? "");

    const resent = await admin
      .post(`/api/platform/invitations/${created.body.id}/resend`)
      .expect(200);
    const newToken = tokenIn(mail.outbox[1]?.text ?? "");
    expect(newToken).not.toBe(oldToken);
    expect(resent.body.link.endsWith(newToken)).toBe(true);
    const server = request(app.getHttpServer());
    await server.post("/api/signup/check").send({ token: oldToken }).expect(404);
    await server.post("/api/signup/check").send({ token: newToken }).expect(200);

    await admin.delete(`/api/platform/invitations/${created.body.id}`).expect(204);
    await server.post("/api/signup/check").send({ token: newToken }).expect(404);
    expect((await admin.get("/api/platform/invitations").expect(200)).body).toHaveLength(0);
    await admin.delete(`/api/platform/invitations/${created.body.id}`).expect(404);
  });

  it("si el correo falla, el enlace no queda creado", async () => {
    const admin = await loginAs(app, ADMIN);
    const send = mail.send;
    mail.send = () => Promise.reject(new Error("proveedor caído"));
    try {
      const failed = await admin
        .post("/api/platform/invitations")
        .send({ email: "ana@hotelmar.test", jobTitle: "owner" })
        .expect(502);
      expect(failed.body.code).toBe("mailFailed");
    } finally {
      mail.send = send;
    }
    expect((await admin.get("/api/platform/invitations").expect(200)).body).toHaveLength(0);
  });

  it("los ajustes cambian el plazo de los enlaces, el correo y el aviso de todos los paneles", async () => {
    const ai = { aiMonthlyCents: 300, aiDailyQuestions: 40, aiDailyReviews: 2 };
    const admin = await loginAs(app, ADMIN);
    await admin
      .put("/api/platform/settings")
      .send({
        ...ai,
        invitationTtlDays: 40,
        mailFromName: "x",
        inviteMessage: "",
        announcement: "",
      })
      .expect(400);
    const saved = await admin
      .put("/api/platform/settings")
      .send({
        ...ai,
        invitationTtlDays: 3,
        mailFromName: "Equipo hostar.ia",
        inviteMessage: "Gracias por venir a <FITUR>.",
        announcement: "Mantenimiento el domingo a las 3:00",
      })
      .expect(200);
    expect(saved.body.invitationTtlDays).toBe(3);

    const created = await admin
      .post("/api/platform/invitations")
      .send({ email: "ana@hotelmar.test", jobTitle: "owner" })
      .expect(201);
    const days = (new Date(created.body.expiresAt).getTime() - Date.now()) / DAY_MS;
    expect(days).toBeGreaterThan(2.9);
    expect(days).toBeLessThan(3.1);
    const [sent] = mail.outbox;
    expect(sent?.fromName).toBe("Equipo hostar.ia");
    // El texto propio va en el correo, escapado: nada de HTML colado desde los ajustes.
    expect(sent?.html).toContain("Gracias por venir a &lt;FITUR&gt;.");

    // El aviso lo ven todos, también un hotel que no tiene nada que ver con el admin.
    const other = await loginAs(app, "direccion@hostalsol.test");
    expect((await other.get("/api/auth/me").expect(200)).body.announcement).toBe(
      "Mantenimiento el domingo a las 3:00",
    );
  });

  it("la lista de hoteles trae recuentos, no datos de huéspedes", async () => {
    const admin = await loginAs(app, ADMIN);
    const hotels = await admin.get("/api/platform/hotels").expect(200);
    expect(hotels.body).toHaveLength(2);
    const sol = hotels.body.find((hotel: { name: string }) => hotel.name === "Hostal Sol");
    expect(sol).toMatchObject({ onboarded: true });
    expect(sol.members).toBeGreaterThan(0);
    expect(sol.rooms).toBeGreaterThan(0);
    expect(Object.keys(sol).sort()).toEqual(
      [
        "aiSpentMicros",
        "channelConnected",
        "createdAt",
        "id",
        "members",
        "name",
        "onboarded",
        "reservations",
        "rooms",
        "suspendedAt",
        "suspensionReason",
      ].sort(),
    );
  });

  it("la app, dentro de un hotel, no puede leer ni tocar los admins ni los ajustes", async () => {
    for (const table of [platformAdmins, platformSettings, accessRequests, platformEvents]) {
      await expect(
        db.transaction(async (tx) => {
          await tx.execute(sql.raw(`set local role ${APP_ROLE}`));
          await tx.select().from(table);
        }),
      ).rejects.toMatchObject({ cause: { code: "42501" } });
    }
  });

  it("«Pide tu alta»: llega a la consola sin duplicarse, se invita con un clic", async () => {
    const web = request(app.getHttpServer());
    const form = {
      name: "Marta Ruiz",
      hotelName: "Hotel Mirador",
      email: "Marta@HotelMirador.test",
      rooms: "11-30",
      town: "Cuenca",
      locale: "es",
      consent: true,
    };
    // Sin consentimiento no se guarda nada.
    await web
      .post("/api/access-requests")
      .send({ ...form, consent: false })
      .expect(400);
    await web.post("/api/access-requests").send(form).expect(202);
    // Pedirlo dos veces responde igual y no llena la lista.
    await web.post("/api/access-requests").send(form).expect(202);
    // Un bot rellena el campo oculto: le decimos que sí y no se guarda.
    await web
      .post("/api/access-requests")
      .send({ ...form, email: "bot@spam.test", nickname: "x" })
      .expect(202);

    const owner = await loginAs(app, "direccion@hostalsol.test");
    await owner.get("/api/platform/access-requests").expect(404);
    const admin = await loginAs(app, ADMIN);
    const list = (await admin.get("/api/platform/access-requests").expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ email: "marta@hotelmirador.test", status: "pending" });

    const link = await admin
      .post(`/api/platform/access-requests/${list[0].id}/invite`)
      .send({ jobTitle: "owner" })
      .expect(201);
    expect(mail.outbox.at(-1)?.to).toBe("marta@hotelmirador.test");
    const invitations = (await admin.get("/api/platform/invitations").expect(200)).body;
    expect(invitations[0]).toMatchObject({ id: link.body.id, hotelName: "Hotel Mirador" });
    expect(invitations[0].note).toContain("Cuenca");
    const after = (await admin.get("/api/platform/access-requests").expect(200)).body;
    expect(after[0].status).toBe("invited");
    // Ya resuelta: ni se reinvita ni se descarta.
    await admin.post(`/api/platform/access-requests/${list[0].id}/dismiss`).expect(409);
  });

  it("descartar una solicitud avisa por correo, en su idioma y con el motivo", async () => {
    const web = request(app.getHttpServer());
    const ask = (email: string, locale: "es" | "en") =>
      web
        .post("/api/access-requests")
        .set("x-forwarded-for", `10.9.0.${locale === "es" ? 1 : 2}`)
        .send({
          name: "Pablo Gil",
          hotelName: "Casa Rural Robles",
          email,
          rooms: "1-10",
          town: "Soria",
          locale,
          consent: true,
        })
        .expect(202);
    await ask("pablo@robles.test", "es");
    await ask("anna@robles.test", "en");
    const admin = await loginAs(app, ADMIN);
    const list = (await admin.get("/api/platform/access-requests").expect(200)).body as {
      id: string;
      email: string;
    }[];
    const idOf = (email: string) => list.find((row) => row.email === email)?.id;

    const before = mail.outbox.length;
    await admin
      .post(`/api/platform/access-requests/${idOf("pablo@robles.test")}/dismiss`)
      .send({
        notify: true,
        reason: "De momento solo damos de alta hoteles de 5 habitaciones o más.",
      })
      .expect(204);
    const sent = mail.outbox.at(-1);
    expect(sent?.to).toBe("pablo@robles.test");
    expect(sent?.subject).toBe("Tu solicitud de alta en hostar.ia");
    expect(sent?.text).toContain("5 habitaciones o más");
    expect(sent?.html).not.toContain("<script");

    await admin
      .post(`/api/platform/access-requests/${idOf("anna@robles.test")}/dismiss`)
      .send({ notify: true })
      .expect(204);
    expect(mail.outbox.at(-1)?.subject).toBe("Your hostar.ia request");
    expect(mail.outbox.length).toBe(before + 2);

    const after = (await admin.get("/api/platform/access-requests").expect(200)).body as {
      email: string;
      status: string;
      notified: boolean;
      dismissReason: string | null;
    }[];
    expect(after.find((row) => row.email === "pablo@robles.test")).toMatchObject({
      status: "dismissed",
      notified: true,
      dismissReason: "De momento solo damos de alta hoteles de 5 habitaciones o más.",
    });
  });

  it("el formulario público frena a quien manda demasiadas desde la misma IP", async () => {
    const web = request(app.getHttpServer());
    const send = (index: number) =>
      web.post("/api/access-requests").send({
        name: "Prueba",
        hotelName: `Hotel ${index}`,
        email: `prueba${index}@hotel.test`,
        rooms: "1-10",
        town: "Soria",
        locale: "es",
        consent: true,
      });
    const codes: number[] = [];
    for (let index = 0; index < 8; index++) codes.push((await send(index)).status);
    expect(codes).toContain(429);
  });

  it("un admin sin hotel entra solo a la consola; una cuenta sin hotel ni admin, no entra", async () => {
    const passwordHash = await hashPassword(TEST_PASSWORD);
    const [admin] = await db
      .insert(users)
      .values({ email: "equipo@hostaria.test", name: "Equipo", passwordHash })
      .returning({ id: users.id });
    await db.insert(platformAdmins).values({ userId: admin?.id ?? "" });
    await db.insert(users).values({ email: "suelto@hostaria.test", name: "Suelto", passwordHash });

    const agent = await loginAs(app, "equipo@hostaria.test");
    const me = (await agent.get("/api/auth/me").expect(200)).body;
    expect(me).toMatchObject({ hotel: null, role: null, platformAdmin: true });
    await agent.get("/api/platform/hotels").expect(200);
    await agent.get("/api/platform/access-requests").expect(200);
    // Lo de un hotel, no: no trabaja en ninguno.
    const blocked = await agent.get("/api/reservations").expect(403);
    expect(blocked.body.code).toBe("noHotel");
    await agent.get("/api/my-hotels").expect(403);

    // Edita su nombre y apellidos (en «Mi cuenta», también sin hotel), y así queda en el registro.
    await agent.patch("/api/auth/me").send({ firstName: " ", lastName: "López" }).expect(400);
    const renamed = await agent
      .patch("/api/auth/me")
      .send({ firstName: "Iván", lastName: "Mansilla" })
      .expect(200);
    expect(renamed.body.user).toMatchObject({
      firstName: "Iván",
      lastName: "Mansilla",
      name: "Iván Mansilla",
    });
    const settings = (await agent.get("/api/platform/settings").expect(200)).body;
    await agent
      .put("/api/platform/settings")
      .send({ ...settings, announcement: "Hola" })
      .expect(200);
    const [logged] = (await agent.get("/api/platform/events").expect(200)).body;
    expect(logged).toMatchObject({ action: "settings_updated", actorName: "Iván Mansilla" });

    // Sin hotel y sin ser admin, ni siquiera abre sesión.
    await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: "suelto@hostaria.test", password: TEST_PASSWORD })
      .expect(401);

    // Si deja de ser admin, su sesión sin hotel deja de valer en la siguiente petición.
    await db.delete(platformAdmins).where(sql`${platformAdmins.userId} = ${admin?.id}`);
    await agent.get("/api/auth/me").expect(401);
  });

  it("el modo soporte entra en un hotel ajeno solo para mirar y configurar, y todo queda apuntado", async () => {
    const admin = await loginAs(app, ADMIN);
    const owner = await loginAs(app, "direccion@hostalsol.test");
    const hotels = (await admin.get("/api/platform/hotels").expect(200)).body as {
      id: string;
      name: string;
    }[];
    const sol = hotels.find((hotel) => hotel.name === "Hostal Sol");
    // Quien no es del equipo no puede ni intentarlo.
    await owner.post(`/api/platform/hotels/${sol?.id}/support`).expect(404);
    await admin.delete("/api/platform/support").expect(409);

    await admin.post(`/api/platform/hotels/${sol?.id}/support`).expect(204);
    const me = (await admin.get("/api/auth/me").expect(200)).body;
    expect(me).toMatchObject({ support: true, role: "owner", hotel: { name: "Hostal Sol" } });

    // Ve el hotel, pero sin los datos personales de los huéspedes.
    const seen = (await owner.get("/api/guests").expect(200)).body as { documentNumber: string }[];
    expect(seen.some((guest) => guest.documentNumber && guest.documentNumber !== "•••")).toBe(true);
    const masked = (await admin.get("/api/guests").expect(200)).body as {
      documentNumber: string;
    }[];
    expect(masked.length).toBe(seen.length);
    expect(
      masked.every((guest) => guest.documentNumber === null || guest.documentNumber === "•••"),
    ).toBe(true);

    // Configurar, sí. Precios, reservas, exportar o cambiar de hotel, no.
    await admin.patch("/api/hotel").send({ name: "Hostal Sol" }).expect(200);
    for (const blocked of [
      admin.put("/api/rates").send({}),
      admin.post("/api/reservations").send({}),
      admin.post("/api/rate-plans").send({}),
      admin.get("/api/invoices/export"),
      admin.get("/api/my-hotels"),
    ]) {
      const response = await blocked.expect(403);
      expect(response.body.code).toBe("supportReadOnly");
    }

    // El hotel ve el acceso, con quién y cuántos cambios; sigue abierto mientras está dentro.
    const [open] = (await owner.get("/api/support-accesses").expect(200)).body;
    expect(open).toMatchObject({ actorName: "Marta Ruiz", changes: 1, endedAt: null });

    await admin.delete("/api/platform/support").expect(204);
    const back = (await admin.get("/api/auth/me").expect(200)).body;
    expect(back).toMatchObject({ support: false, hotel: { name: "sample_colibri" } });
    const [closed] = (await owner.get("/api/support-accesses").expect(200)).body;
    expect(closed.endedAt).not.toBeNull();

    const events = (await admin.get("/api/platform/events").expect(200)).body as {
      action: string;
      target: string;
      detail: string | null;
    }[];
    expect(events.slice(0, 3)).toMatchObject([
      { action: "support_ended", target: "Hostal Sol" },
      { action: "support_change", target: "Hostal Sol", detail: "Ajustes del hotel · cambiar" },
      { action: "support_started", target: "Hostal Sol" },
    ]);

    // Los accesos son del hotel: la app no puede escribirlos ni borrarlos.
    await expect(
      withHotel(db, sol?.id ?? "", (tx) => tx.delete(supportAccesses)),
    ).rejects.toThrow();
  });

  it("dar de baja un hotel corta su acceso sin borrar nada, y se puede reactivar", async () => {
    const owner = await loginAs(app, "direccion@hostalsol.test");
    const admin = await loginAs(app, ADMIN);
    const list = (await admin.get("/api/platform/hotels").expect(200)).body as {
      id: string;
      name: string;
      reservations: number;
    }[];
    const sol = list.find((hotel) => hotel.name.includes("Sol"));
    if (!sol) throw new Error("Falta el Hostal Sol");
    const url = `/api/platform/hotels/${sol.id}`;

    // Sin motivo, o con el nombre mal escrito, no se da de baja.
    await admin.post(`${url}/suspend`).send({ reason: "", confirmName: sol.name }).expect(400);
    const wrong = await admin
      .post(`${url}/suspend`)
      .send({ reason: "Lo pide el hotel", confirmName: "Otro hotel" })
      .expect(422);
    expect(wrong.body.code).toBe("confirmMismatch");
    await owner.get("/api/auth/me").expect(200);

    // El nombre vale sin mayúsculas ni acentos exactos.
    await admin
      .post(`${url}/suspend`)
      .send({ reason: "Lo pide el hotel", confirmName: `  ${sol.name.toUpperCase()} ` })
      .expect(204);
    await admin
      .post(`${url}/suspend`)
      .send({ reason: "Otra vez", confirmName: sol.name })
      .expect(409);

    // Su sesión abierta deja de valer y no puede volver a entrar.
    await owner.get("/api/auth/me").expect(401);
    const blocked = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: "direccion@hostalsol.test", password: TEST_PASSWORD })
      .expect(403);
    expect(blocked.body.code).toBe("hotelSuspended");

    // Nada se ha borrado, y la consola dice desde cuándo y por qué.
    const after = (await admin.get("/api/platform/hotels").expect(200)).body as {
      id: string;
      reservations: number;
      suspendedAt: string | null;
      suspensionReason: string | null;
    }[];
    expect(after.find((hotel) => hotel.id === sol.id)).toMatchObject({
      reservations: sol.reservations,
      suspensionReason: "Lo pide el hotel",
      suspendedAt: expect.any(String),
    });

    // El rol de la app no puede reactivarlo por su cuenta: solo la plataforma.
    await expect(
      withHotel(db, sol.id, (tx) =>
        tx.update(hotels).set({ suspendedAt: null }).where(sql`${hotels.id} = ${sol.id}`),
      ),
    ).rejects.toThrow();

    await admin.post(`${url}/reactivate`).expect(204);
    await admin.post(`${url}/reactivate`).expect(409);
    await loginAs(app, "direccion@hostalsol.test");

    const events = (await admin.get("/api/platform/events").expect(200)).body as {
      action: string;
      target: string;
      detail: string | null;
      actorEmail: string;
    }[];
    expect(events.slice(0, 2)).toMatchObject([
      { action: "hotel_reactivated", target: sol.name, actorEmail: ADMIN },
      { action: "hotel_suspended", target: sol.name, detail: "Lo pide el hotel" },
    ]);
  });

  it("el registro apunta cada acción de la consola, y solo lo ve la plataforma", async () => {
    const admin = await loginAs(app, ADMIN);
    const sent = await admin
      .post("/api/platform/invitations")
      .send({ email: "ana@hotelmar.test", hotelName: "Hotel Mar", jobTitle: "owner" })
      .expect(201);
    await admin.post(`/api/platform/invitations/${sent.body.id}/resend`).expect(200);
    await admin.delete(`/api/platform/invitations/${sent.body.id}`).expect(204);
    const settings = (await admin.get("/api/platform/settings").expect(200)).body;
    await admin
      .put("/api/platform/settings")
      .send({ ...settings, invitationTtlDays: 10 })
      .expect(200);
    // Guardar sin cambiar nada no ensucia el registro.
    await admin
      .put("/api/platform/settings")
      .send({ ...settings, invitationTtlDays: 10 })
      .expect(200);

    const events = (await admin.get("/api/platform/events").expect(200)).body as {
      action: string;
      target: string;
      detail: string | null;
    }[];
    expect(events.map((entry) => entry.action)).toEqual([
      "settings_updated",
      "invitation_revoked",
      "invitation_resent",
      "hotel_invited",
    ]);
    expect(events[1]?.target).toBe("ana@hotelmar.test · Hotel Mar");
    expect(events[0]?.detail).toBe("Plazo de los enlaces: 7 → 10");

    const owner = await loginAs(app, "direccion@hostalsol.test");
    await owner.get("/api/platform/events").expect(404);
    await expect(
      withHotel(db, (await db.select({ id: hotels.id }).from(hotels).limit(1))[0]?.id ?? "", (tx) =>
        tx.select().from(platformEvents),
      ),
    ).rejects.toThrow();
  });

  it("los correos escapan lo que escribe la gente", () => {
    const message = teamInviteMail({
      to: "a@b.test",
      link: "http://localhost:4000/alta#x",
      expiresAt: new Date("2027-01-10T10:00:00Z"),
      fromName: "hostar.ia",
      hotelName: '<img src=x onerror="alert(1)">',
      inviterName: "Marta",
      role: "reception",
    });
    expect(message.html).not.toContain("<img");
    expect(message.html).toContain("como recepción");
    const hotel = hotelInviteMail({
      to: "a@b.test",
      link: "http://localhost:4000/alta#x",
      expiresAt: new Date("2027-01-10T10:00:00Z"),
      fromName: "hostar.ia",
      message: "",
    });
    expect(hotel.text).toContain("10 de enero");
  });
});
