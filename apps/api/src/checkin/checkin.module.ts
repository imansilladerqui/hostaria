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
import { CheckinController } from "./checkin.controller.js";
import { CheckinService } from "./checkin.service.js";
import { CheckinReminderService } from "./checkinReminder.service.js";

const QUEUE = "checkin-mails";

/** Cada hora en punto. Una sola vez aunque haya varias instancias de la API. */
@Injectable()
class CheckinMailScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(CheckinMailScheduler.name);
  private readonly queue: Queue;
  private worker: Worker | undefined;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly reminders: CheckinReminderService,
  ) {
    this.queue = new Queue(QUEUE, { connection: { url: env.REDIS_URL } });
  }

  async onApplicationBootstrap() {
    try {
      await this.queue.upsertJobScheduler("hourly", { pattern: "0 * * * *" });
      this.worker = new Worker(QUEUE, () => this.reminders.sendDue(), {
        connection: { url: this.env.REDIS_URL },
        concurrency: 1,
      });
    } catch (error) {
      this.logger.warn(`Sin correos de check-in programados (¿Redis?): ${String(error)}`);
    }
  }

  async onApplicationShutdown() {
    await this.worker?.close();
    await this.queue.close();
  }
}

/** Check-in online: el enlace de cada reserva, sus correos y lo que el huésped envía. */
@Module({
  controllers: [CheckinController],
  providers: [CheckinService, CheckinReminderService, CheckinMailScheduler],
})
export class CheckinModule {}
