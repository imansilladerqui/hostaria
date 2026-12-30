import { addDays, todayIn } from "@hostaria/shared";
import type { INestApplication } from "@nestjs/common";
import { and, eq, gt, isNotNull, lt } from "drizzle-orm";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CheckinReminderService } from "../src/checkin/checkinReminder.service.js";
import type { Database } from "../src/db/client.js";
import { hotels, reservations } from "../src/db/schema.js";
import { MAIL_CLIENT } from "../src/mail/mailClient.js";
import type { SimulatedMailClient } from "./simulators/mail.js";
import { createTestApp, createTestDatabase, resetDatabase } from "./testApp.js";

const today = todayIn("Europe/Madrid");

describe("correos de check-in", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let db: Database;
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
    const [hotel] = await db.select().from(hotels).where(eq(hotels.name, "sample_colibri"));
    colibri = hotel?.id ?? "";
  });

  const inHouse = async () => {
    const [row] = await db
      .select()
      .from(reservations)
      .where(
        and(
          eq(reservations.hotelId, colibri),
          eq(reservations.status, "checked_in"),
          isNotNull(reservations.roomId),
          lt(reservations.checkIn, today),
          gt(reservations.checkOut, today),
        ),
      )
      .limit(1);
    if (!row) throw new Error("El seed no tiene una estancia en curso");
    return row;
  };

  it("como mucho una invitación y un recordatorio, de día y solo a quien falta", async () => {
    const mail = app.get<SimulatedMailClient>(MAIL_CLIENT);
    const sender = app.get(CheckinReminderService);
    const base = await inHouse();
    await db.update(reservations).set({ guestEmail: null });
    await db
      .update(reservations)
      .set({
        status: "confirmed",
        roomId: null,
        guestEmail: "ana@correo.test",
        checkIn: addDays(today, 3),
        checkOut: addDays(today, 5),
      })
      .where(eq(reservations.id, base.id));
    const at = (days: number, hour: string) => new Date(`${addDays(today, days)}T${hour}:00Z`);
    const mine = () => mail.outbox.filter((one) => one.to === "ana@correo.test");
    const before = mine().length;

    expect(await sender.sendDue(at(0, "03:00"))).toBe(0);
    expect(await sender.sendDue(at(0, "11:00"))).toBe(1);
    expect(await sender.sendDue(at(0, "12:00"))).toBe(0);
    expect(await sender.sendDue(at(1, "11:00"))).toBe(0);
    expect(await sender.sendDue(at(2, "11:00"))).toBe(1);
    expect(await sender.sendDue(at(2, "15:00"))).toBe(0);
    expect(mine()).toHaveLength(before + 2);

    const token = /checkin#([\w-]+)/.exec(mine().at(-1)?.text ?? "")?.[1];
    await request(app.getHttpServer()).post("/api/public/checkin/open").send({ token }).expect(200);
  });

  it("quien ya envió sus datos no recibe nada", async () => {
    const base = await inHouse();
    await db.update(reservations).set({ guestEmail: null });
    await db
      .update(reservations)
      .set({
        status: "confirmed",
        guestEmail: "ana@correo.test",
        checkIn: addDays(today, 2),
        checkOut: addDays(today, 4),
        roomId: null,
        onlineCheckinAt: new Date(),
      })
      .where(eq(reservations.id, base.id));
    expect(await app.get(CheckinReminderService).sendDue(new Date(`${today}T11:00:00Z`))).toBe(0);
  });
});
