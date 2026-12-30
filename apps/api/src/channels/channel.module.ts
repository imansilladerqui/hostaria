import {
  Inject,
  Injectable,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import { ENV } from "../config/config.module.js";
import type { Env } from "../config/env.js";
import { ReservationsModule } from "../reservations/reservations.module.js";
import { ChannelController } from "./channel.controller.js";
import { ChannelService } from "./channel.service.js";
import { CHANNEL_CLIENT } from "./channelClient.js";
import { channelClientFrom } from "./channexClient.js";

const RECONCILE_QUEUE = "channel-reconcile";
const PULL_EVERY_MS = 5 * 60_000;

/**
 * Las reservas nuevas cada 5 minutos, y cada noche (04:00, Madrid) el año entero. Es un «job scheduler» de BullMQ:
 * aunque haya varias instancias de la API, cada noche se ejecuta una sola vez, porque el
 * trabajo programado es uno y lo coge un único consumidor.
 */
@Injectable()
class ChannelReconcileScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ChannelReconcileScheduler.name);
  private readonly queue: Queue;
  private worker: Worker | undefined;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly channel: ChannelService,
  ) {
    this.queue = new Queue(RECONCILE_QUEUE, { connection: { url: env.REDIS_URL } });
  }

  async onApplicationBootstrap() {
    try {
      await this.queue.upsertJobScheduler(
        "nightly",
        { pattern: "0 4 * * *", tz: "Europe/Madrid" },
        { name: "nightly" },
      );
      await this.queue.upsertJobScheduler("pull", { every: PULL_EVERY_MS }, { name: "pull" });
      const run = (name: string) =>
        name === "pull" ? this.channel.pullAll() : this.channel.reconcileAll();
      this.worker = new Worker(RECONCILE_QUEUE, (job) => run(job.name), {
        connection: { url: this.env.REDIS_URL },
        concurrency: 1,
      });
    } catch (error) {
      this.logger.warn(`Sin reconciliación programada (¿Redis?): ${String(error)}`);
    }
  }

  async onApplicationShutdown() {
    await this.worker?.close();
    await this.queue.close();
  }
}

/** Portales vía Channex. El cliente se elige aquí: sin clave, uno que lo dice claramente. */
@Module({
  imports: [ReservationsModule],
  controllers: [ChannelController],
  providers: [
    ChannelService,
    ChannelReconcileScheduler,
    { provide: CHANNEL_CLIENT, inject: [ENV], useFactory: channelClientFrom },
  ],
  exports: [ChannelService],
})
export class ChannelModule {}
