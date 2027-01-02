import { Module } from "@nestjs/common";
import { ActivityModule } from "../activity/index.js";
import { PlatformModule } from "../platform/index.js";
import { BookingsController } from "./bookings.controller.js";
import { BookingsService } from "./bookings.service.js";
import { HotelsController } from "./hotels.controller.js";
import { HotelsService } from "./hotels.service.js";
import { HotelsMcpTools } from "./mcpTools.js";
import { OverviewController } from "./overview.controller.js";
import { OverviewService } from "./overview.service.js";
import { RecordsService } from "./records.service.js";
import { RetentionService } from "./retention.service.js";
import { RoomsController } from "./rooms.controller.js";
import { RoomsService } from "./rooms.service.js";
import { HotelsDb } from "./scope.js";
import { StaffService } from "./staff.service.js";
import { StaysService } from "./stays.service.js";

@Module({
  imports: [ActivityModule, PlatformModule],
  controllers: [HotelsController, RoomsController, BookingsController, OverviewController],
  providers: [
    HotelsDb,
    HotelsService,
    RoomsService,
    BookingsService,
    RecordsService,
    RetentionService,
    StaffService,
    OverviewService,
    StaysService,
    HotelsMcpTools,
  ],
  exports: [StaysService, HotelsService, RecordsService],
})
export class HotelsModule {}
