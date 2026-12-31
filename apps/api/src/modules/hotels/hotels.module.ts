import { Module } from "@nestjs/common";
import { ActivityModule } from "../activity/index.js";
import { PlatformModule } from "../platform/index.js";
import { HotelsController } from "./hotels.controller.js";
import { HotelsService } from "./hotels.service.js";
import { HotelsMcpTools } from "./mcpTools.js";
import { RoomsController } from "./rooms.controller.js";
import { RoomsService } from "./rooms.service.js";
import { HotelsDb } from "./scope.js";
import { StaffService } from "./staff.service.js";

@Module({
  imports: [ActivityModule, PlatformModule],
  controllers: [HotelsController, RoomsController],
  providers: [HotelsDb, HotelsService, RoomsService, StaffService, HotelsMcpTools],
})
export class HotelsModule {}
