import { Module } from "@nestjs/common";
import { RoomsController, RoomTypesController } from "./inventory.controller.js";
import { RoomsService } from "./rooms.service.js";
import { RoomTypesService } from "./roomTypes.service.js";

/** Inventario: qué se vende (tipos de habitación) y con qué (habitaciones físicas). */
@Module({
  controllers: [RoomTypesController, RoomsController],
  providers: [RoomTypesService, RoomsService],
  exports: [RoomTypesService, RoomsService],
})
export class InventoryModule {}
