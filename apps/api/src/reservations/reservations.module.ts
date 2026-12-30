import { Module } from "@nestjs/common";
import { PlanningService } from "./planning.service.js";
import { PlanningController, ReservationsController } from "./reservations.controller.js";
import { ReservationsService } from "./reservations.service.js";

/** Reservas: el núcleo del PMS. Lee inventario y tarifas; nunca vende dos veces la misma noche. */
@Module({
  controllers: [ReservationsController, PlanningController],
  providers: [ReservationsService, PlanningService],
  exports: [ReservationsService],
})
export class ReservationsModule {}
