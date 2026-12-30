import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AI_CLIENT, type AiClient } from "../src/ai/aiClient.js";
import { AppModule } from "../src/app.module.js";
import { setupApp } from "../src/app.setup.js";
import { PAYMENT_CLIENT } from "../src/booking/paymentClient.js";
import { CHANNEL_CLIENT } from "../src/channels/channelClient.js";
import { createDatabase, createPool, type Database } from "../src/db/client.js";
import { MAIL_CLIENT } from "../src/mail/mailClient.js";
import { TEST_PASSWORD } from "./fixtures.js";
import { SimulatedAiClient } from "./simulators/aiSimulator.js";
import { SimulatedChannelClient } from "./simulators/channel.js";
import { SimulatedMailClient } from "./simulators/mail.js";
import { SimulatedPaymentClient } from "./simulators/payments.js";

/**
 * Levanta la app completa (la misma que en producción) contra la base de los tests. Lo único
 * que cambia son los servicios de fuera (IA, Channex, correo): en su lugar, los de
 * `simulators/`, que contestan sin red ni claves.
 */
export const createTestApp = async (ai: AiClient | null = new SimulatedAiClient()) => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AI_CLIENT)
    .useValue(ai)
    .overrideProvider(CHANNEL_CLIENT)
    .useValue(new SimulatedChannelClient())
    .overrideProvider(PAYMENT_CLIENT)
    .useValue(new SimulatedPaymentClient())
    .overrideProvider(MAIL_CLIENT)
    .useValue(new SimulatedMailClient())
    .compile();
  const app = setupApp(moduleRef.createNestApplication());
  await app.init();
  return app;
};

/** Conexión directa a la base, para preparar datos o comprobar lo que quedó guardado. */
export const createTestDatabase = () => {
  const pool = createPool(process.env.DATABASE_URL ?? "");
  return { pool, db: createDatabase(pool) as Database };
};

export { resetDatabase } from "./fixtures.js";

/** Inicia sesión y devuelve un agente que conserva la cookie entre peticiones. */
export const loginAs = async (app: INestApplication, email: string, password = TEST_PASSWORD) => {
  const agent = request.agent(app.getHttpServer());
  await agent.post("/api/auth/login").send({ email, password }).expect(204);
  return agent;
};
