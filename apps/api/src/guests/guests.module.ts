import { Module } from "@nestjs/common";
import { ReservationsModule } from "../reservations/reservations.module.js";
import { GuestsController } from "./guests.controller.js";
import { GuestsService } from "./guests.service.js";

/** Huéspedes, check-in y check-out. */
@Module({
  imports: [ReservationsModule],
  controllers: [GuestsController],
  providers: [GuestsService],
})
export class GuestsModule {}
