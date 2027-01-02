import { Module } from "@nestjs/common";
import { AiModule } from "../../kernel/ai/ai.module.js";
import { ActivityModule } from "../activity/index.js";
import { HotelsModule } from "../hotels/index.js";
import { PlatformModule } from "../platform/index.js";
import { AssistantController } from "./assistant.controller.js";
import { AssistantService } from "./assistant.service.js";
import { BudgetsController } from "./budgets.controller.js";
import { BudgetsService } from "./budgets.service.js";
import { ConversationsService } from "./conversations.service.js";
import { DocumentsController } from "./documents.controller.js";
import { DocumentsService } from "./documents.service.js";
import { AssistantMcpTools } from "./mcpTools.js";
import { MemoriesService } from "./memories.service.js";
import { TracesController } from "./traces.controller.js";

@Module({
  imports: [AiModule, HotelsModule, PlatformModule, ActivityModule],
  controllers: [AssistantController, DocumentsController, TracesController, BudgetsController],
  providers: [
    AssistantService,
    ConversationsService,
    DocumentsService,
    AssistantMcpTools,
    MemoriesService,
    BudgetsService,
  ],
})
export class AssistantModule {}
