import { addDays, type IsoDate, todayIn } from "@hostaria/shared";
import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { Queue } from "bullmq";
import { eq } from "drizzle-orm";
import { ENV } from "../config/config.module.js";
import type { Env } from "../config/env.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { afterCommit, type Transaction } from "../db/hotelScope.js";
import { channelUpdates, hotels } from "../db/schema.js";

export const CHANNEL_QUEUE = "channel-updates";
export const CHANNEL_MAX_ATTEMPTS = 8;
/** Hasta dónde venden los portales: un año. */
export const CHANNEL_HORIZON_DAYS = 365;

export type ChannelJob = { updateId: string; hotelId: string };

/**
 * Reintentos como los partes: espera exponencial con algo de azar, de 30 s a
 * ~1 h. Un portal sin el dato bueno vende de más: mejor insistir rápido que esperar horas.
 */
const jobOptions = (updateId: string) => ({
  jobId: updateId,
  attempts: CHANNEL_MAX_ATTEMPTS,
  backoff: { type: "exponential", delay: 30_000, jitter: 0.5 },
  removeOnComplete: 1_000,
  removeOnFail: 5_000,
});

/**
 * El outbox hacia los portales. Quien cambia disponibilidad o precios llama a
 * `markDirty` DENTRO de su transacción: si el cambio se confirma, el aviso existe; si se
 * deshace, el aviso también. El envío lo hace el worker, después del commit.
 */
@Injectable()
export class ChannelOutbox implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ChannelOutbox.name);
  private readonly queue: Queue<ChannelJob>;

  constructor(
    @Inject(ENV) env: Env,
    @Inject(DB_ROOT) private readonly root: Database,
  ) {
    this.queue = new Queue<ChannelJob>(CHANNEL_QUEUE, { connection: { url: env.REDIS_URL } });
  }

  /** Apunta un tramo [from, to) de un tipo. No hace nada si el hotel no tiene Channex. */
  async markDirty(
    tx: Transaction | Database,
    hotelId: string,
    roomTypeId: string,
    from: IsoDate,
    to: IsoDate,
  ) {
    if (to <= from) return;
    const [hotel] = await tx
      .select({ propertyId: hotels.channexPropertyId })
      .from(hotels)
      .where(eq(hotels.id, hotelId));
    if (!hotel?.propertyId) return;
    const [row] = await tx
      .insert(channelUpdates)
      .values({ hotelId, roomTypeId, dateFrom: from, dateTo: to })
      .returning({ id: channelUpdates.id });
    if (row) this.enqueueAfterCommit({ updateId: row.id, hotelId });
  }

  /** De hoy a un año: lo que cambia cuando entra o sale una habitación del inventario. */
  async markHorizon(tx: Transaction | Database, hotelId: string, roomTypeId: string) {
    const [hotel] = await tx
      .select({ timezone: hotels.timezone })
      .from(hotels)
      .where(eq(hotels.id, hotelId));
    const today = todayIn(hotel?.timezone ?? "Europe/Madrid");
    await this.markDirty(tx, hotelId, roomTypeId, today, addDays(today, CHANNEL_HORIZON_DAYS));
  }

  enqueueAfterCommit(job: ChannelJob) {
    afterCommit(() => {
      this.enqueue(job).catch((error: unknown) =>
        // Sin Redis, el tramo sigue pendiente en la base: el barrido lo recoge al arrancar.
        this.logger.warn(`No se pudo encolar el envío ${job.updateId}: ${String(error)}`),
      );
    });
  }

  /** Un trabajo terminado sigue en Redis con su id: se quita antes de volver a encolar. */
  async enqueue(job: ChannelJob) {
    const previous = await this.queue.getJob(job.updateId);
    if (previous && ((await previous.isFailed()) || (await previous.isCompleted()))) {
      await previous.remove();
    }
    return this.queue.add("push", job, jobOptions(job.updateId));
  }

  async onApplicationBootstrap() {
    const pending = await this.root
      .select({ updateId: channelUpdates.id, hotelId: channelUpdates.hotelId })
      .from(channelUpdates)
      .where(eq(channelUpdates.status, "pending"));
    await Promise.all(pending.map((job) => this.enqueue(job))).catch((error: unknown) =>
      this.logger.warn(`Barrido de envíos a portales sin Redis: ${String(error)}`),
    );
  }

  async onApplicationShutdown() {
    await this.queue.close();
  }
}

/** Global: reservas, tarifas e inventario lo usan sin importar el módulo de portales. */
@Global()
@Module({ providers: [ChannelOutbox], exports: [ChannelOutbox] })
export class ChannelOutboxModule {}
