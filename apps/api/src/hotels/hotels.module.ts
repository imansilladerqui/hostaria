import { Module } from "@nestjs/common";
import { HotelsController } from "./hotels.controller.js";
import { HotelsService } from "./hotels.service.js";
import { MyHotelsController } from "./myHotels.controller.js";
import { MyHotelsService } from "./myHotels.service.js";

@Module({
  controllers: [HotelsController, MyHotelsController],
  providers: [HotelsService, MyHotelsService],
})
export class HotelsModule {}
