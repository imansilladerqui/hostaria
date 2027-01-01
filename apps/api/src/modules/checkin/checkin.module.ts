import { Module } from "@nestjs/common";
import { ActivityModule } from "../activity/index.js";
import { HotelsModule } from "../hotels/index.js";
import { DeskController } from "./desk.controller.js";
import { DeskService } from "./desk.service.js";
import { GuestController } from "./guest.controller.js";
import { GuestService } from "./guest.service.js";
import { InvitationsService } from "./invitations.service.js";
import { KeysService } from "./keys.service.js";
import { CheckinDb } from "./scope.js";

@Module({
  imports: [ActivityModule, HotelsModule],
  controllers: [GuestController, DeskController],
  providers: [CheckinDb, InvitationsService, KeysService, GuestService, DeskService],
})
export class CheckinModule {}
