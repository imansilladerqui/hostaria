import { Module } from "@nestjs/common";
import { AiModule } from "../../kernel/ai/ai.module.js";
import { ActivityModule } from "../activity/index.js";
import { HotelsModule } from "../hotels/index.js";
import { DeskController } from "./desk.controller.js";
import { DeskService } from "./desk.service.js";
import { GuestController } from "./guest.controller.js";
import { GuestService } from "./guest.service.js";
import { GuestChatService } from "./guestChat.service.js";
import { InvitationsService } from "./invitations.service.js";
import { KeysService } from "./keys.service.js";
import { CheckinMcpTools } from "./mcpTools.js";
import { CheckinDb } from "./scope.js";

@Module({
  imports: [AiModule, ActivityModule, HotelsModule],
  controllers: [GuestController, DeskController],
  providers: [
    CheckinDb,
    InvitationsService,
    KeysService,
    GuestService,
    DeskService,
    GuestChatService,
    CheckinMcpTools,
  ],
})
export class CheckinModule {}
