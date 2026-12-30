import { Queue, Worker } from "bullmq";
import { CHANNEL_QUEUE, type ChannelJob } from "./channels/channelOutbox.js";
import { processChannelJob } from "./channels/channelPush.js";
import { channelClientFrom } from "./channels/channexClient.js";
import { loadEnv } from "./config/env.js";
import { createDatabase, createPool } from "./db/client.js";
import { anonymizeExpired } from "./privacy/retention.js";

/**
 * El worker: un proceso aparte de la API que vacía las colas. Separarlo permite escalar cada
 * uno por su lado y que un servicio externo lento nunca frene las peticiones del panel.
 * Arranca con `pnpm worker` (en `pnpm dev` va junto a la API).
 */
const env = loadEnv();
const pool = createPool(env.DATABASE_URL);
const root = createDatabase(pool);

/** Los envíos a los portales: disponibilidad y precios a Channex. */
const channelDeps = { root, client: channelClientFrom(env) };
const channelWorker = new Worker<ChannelJob>(
  CHANNEL_QUEUE,
  (job) => processChannelJob(channelDeps, job.data, job.attemptsMade + 1),
  // De uno en uno y con tope: Channex admite 10 envíos por minuto y propiedad.
  { connection: { url: env.REDIS_URL }, concurrency: 1, limiter: { max: 10, duration: 60_000 } },
);
channelWorker.on("failed", (job, error) => {
  console.warn(
    `Envío a portales ${job?.data.updateId} intento ${job?.attemptsMade}: ${error.message}`,
  );
});
/**
 * Cada noche a las 3:30 (Madrid): se anonimiza lo que cumplió el plazo legal. Un trabajo
 * repetido de BullMQ: con varios workers corre una sola vez, y si el worker estaba parado,
 * corre al arrancar.
 */
const RETENTION_QUEUE = "retention";
const retentionQueue = new Queue(RETENTION_QUEUE, { connection: { url: env.REDIS_URL } });
await retentionQueue.upsertJobScheduler(
  "nightly",
  { pattern: "30 3 * * *", tz: "Europe/Madrid" },
  { name: "anonymize" },
);
const retentionWorker = new Worker(RETENTION_QUEUE, () => anonymizeExpired(root), {
  connection: { url: env.REDIS_URL },
});
retentionWorker.on("completed", (_job, result: { guests: number; reservations: number }) => {
  if (result.guests || result.reservations)
    console.log(`Anonimizadas ${result.guests} fichas y ${result.reservations} reservas`);
});
retentionWorker.on("failed", (_job, error) => console.warn(`Anonimizar: ${error.message}`));

console.log("Worker de envíos a portales y retención de datos escuchando");

const shutdown = async () => {
  await Promise.all([channelWorker.close(), retentionWorker.close(), retentionQueue.close()]);
  await pool.end();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
