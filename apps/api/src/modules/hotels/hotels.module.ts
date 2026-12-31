import { Module } from "@nestjs/common";
import { ActivityModule } from "../activity/index.js";
import { PlatformModule } from "../platform/index.js";
import { HotelsController } from "./hotels.controller.js";
import { HotelsService } from "./hotels.service.js";
import { HotelsMcpTools } from "./mcpTools.js";
import { HotelsDb } from "./scope.js";
import { StaffService } from "./staff.service.js";

@Module({
  imports: [ActivityModule, PlatformModule],
  controllers: [HotelsController],
  providers: [HotelsDb, HotelsService, StaffService, HotelsMcpTools],
})
export class HotelsModule {}
