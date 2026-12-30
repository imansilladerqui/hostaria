import {
  BadGatewayException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { apiError } from "../common/apiError.js";
import { ENV } from "../config/config.module.js";
import type { Env } from "../config/env.js";
import { AI_CLIENT, type AiClient, redact } from "./aiClient.js";
import { ProposalProblem } from "./aiTools.js";
import { AiUsageService, type AiUse } from "./aiUsage.service.js";

/**
 * La única puerta a la IA incluida: el chat, los mensajes, la revisión y la importación pasan por
 * aquí, con sus límites de uso (`AiUsageService`). La
 * clave es de hostar.ia, así que lo que falla se registra (sin la clave) y al hotel solo le
 * llega que la IA no ha respondido.
 */
@Injectable()
export class AiGateway {
  private readonly logger = new Logger(AiGateway.name);

  constructor(
    @Inject(AI_CLIENT) private readonly client: AiClient | null,
    @Inject(ENV) private readonly env: Env,
    private readonly usage: AiUsageService,
  ) {}

  async withAi<T>(use: AiUse, task: (client: AiClient) => Promise<T>): Promise<T> {
    const client = this.client;
    if (!client) {
      throw new ServiceUnavailableException(
        apiError("aiUnavailable", "La IA no está disponible en este momento"),
      );
    }
    return this.usage.run(use, () => this.ask(use.hotelId, () => task(client)));
  }

  /** Lo que falla en el modelo se traduce aquí; los límites se comprueban antes y salen tal cual. */
  private async ask<T>(hotelId: string, task: () => Promise<T>): Promise<T> {
    try {
      return await task();
    } catch (error) {
      if (error instanceof ProposalProblem) throw error;
      const message = redact(
        error instanceof Error ? error.message : String(error),
        this.env.ANTHROPIC_API_KEY ?? "",
      );
      this.logger.warn(`La IA falló en el hotel ${hotelId}: ${message}`);
      throw new BadGatewayException(
        apiError("aiProviderError", "La IA no ha respondido. Prueba otra vez en un momento"),
      );
    }
  }
}
