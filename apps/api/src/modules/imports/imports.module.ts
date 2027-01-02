import { Module } from "@nestjs/common";
import { AiModule } from "../../kernel/ai/ai.module.js";
import { HotelsModule } from "../hotels/index.js";
import { ImportsController } from "./imports.controller.js";
import { ImportsService } from "./imports.service.js";
import { ImportsDb } from "./scope.js";

@Module({
  imports: [AiModule, HotelsModule],
  controllers: [ImportsController],
  providers: [ImportsDb, ImportsService],
})
export class ImportsModule {}
