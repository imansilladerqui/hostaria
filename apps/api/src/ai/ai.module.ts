import { Module } from "@nestjs/common";
import { ENV } from "../config/config.module.js";
import { InventoryModule } from "../inventory/inventory.module.js";
import { RatesModule } from "../rates/rates.module.js";
import { ReservationsModule } from "../reservations/reservations.module.js";
import { AiController } from "./ai.controller.js";
import { AiService } from "./ai.service.js";
import { AI_CLIENT, includedAiClient } from "./aiClient.js";
import { AiGateway } from "./aiGateway.js";
import { AiImportService } from "./aiImport.service.js";
import { AiUsageService } from "./aiUsage.service.js";
import { ApiCaller } from "./apiCaller.js";
import { ImportCheckService } from "./importCheck.service.js";

/** La IA incluida en hostar.ia. Ejecuta con los servicios de siempre. */
@Module({
  imports: [ReservationsModule, RatesModule, InventoryModule],
  controllers: [AiController],
  providers: [
    AiService,
    AiGateway,
    AiUsageService,
    AiImportService,
    ImportCheckService,
    ApiCaller,
    { provide: AI_CLIENT, inject: [ENV], useFactory: includedAiClient },
  ],
  exports: [AiService],
})
export class AiModule {}
