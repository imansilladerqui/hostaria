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
import { BookingSettingsController, PublicBookingController } from "./booking.controller.js";
import { BookingService } from "./booking.service.js";
import { McpController } from "./mcp.controller.js";
import { PAYMENT_CLIENT } from "./paymentClient.js";
import { paymentClientFrom } from "./stripeClient.js";

const QUEUE = "booking-payments";
const EVERY_MS = 5 * 60_000;

/** Cada 5 minutos, los cobros a medias. Una sola vez aunque haya varias instancias. */
@Injectable()
class PaymentSweepScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(PaymentSweepScheduler.name);
  private readonly queue: Queue;
  private worker: Worker | undefined;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly booking: BookingService,
  ) {
    this.queue = new Queue(QUEUE, { connection: { url: env.REDIS_URL } });
  }

  async onApplicationBootstrap() {
    try {
      await this.queue.upsertJobScheduler("sweep", { every: EVERY_MS });
      this.worker = new Worker(QUEUE, () => this.booking.sweep(), {
        connection: { url: this.env.REDIS_URL },
        concurrency: 1,
      });
    } catch (error) {
      this.logger.warn(`Sin revisión de cobros programada (¿Redis?): ${String(error)}`);
    }
  }

  async onApplicationShutdown() {
    await this.worker?.close();
    await this.queue.close();
  }
}

/** Reserva y pago online. Sin clave de Stripe, el cliente lo dice claramente. */
@Module({
  imports: [ReservationsModule],
  controllers: [BookingSettingsController, PublicBookingController, McpController],
  providers: [
    BookingService,
    PaymentSweepScheduler,
    { provide: PAYMENT_CLIENT, inject: [ENV], useFactory: paymentClientFrom },
  ],
  exports: [BookingService],
})
export class BookingModule {}
