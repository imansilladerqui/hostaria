import {
  type CreateReservationInput,
  createReservationSchema,
  type MoveReservationInput,
  moveReservationSchema,
  type Planning,
  type PlanningQuery,
  planningQuerySchema,
  type Reservation,
  type ReservationDetail,
  type ReservationsQuery,
  reservationsQuerySchema,
  type UpdateReservationInput,
  updateReservationSchema,
} from "@hostaria/shared";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { CurrentSession, Roles } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { PlanningService } from "./planning.service.js";
import { ReservationsService } from "./reservations.service.js";

/** Leer: cualquier rol (limpieza necesita ver llegadas y salidas). Cambiar: dirección y recepción. */
@Controller("reservations")
export class ReservationsController {
  constructor(private readonly reservations: ReservationsService) {}

  /** GET /api/reservations?from=2026-12-22&to=2027-01-04 */
  @Get()
  list(
    @CurrentSession() session: SessionContext,
    @Query(new ZodValidationPipe(reservationsQuerySchema)) query: ReservationsQuery,
  ): Promise<Reservation[]> {
    return this.reservations.list(session.hotel.id, query);
  }

  @Get(":id")
  get(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ReservationDetail> {
    return this.reservations.get(session.hotel.id, id);
  }

  @Post()
  @Roles("owner", "reception")
  create(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(createReservationSchema)) body: CreateReservationInput,
  ): Promise<ReservationDetail> {
    return this.reservations.create(session.hotel.id, body);
  }

  @Patch(":id")
  @Roles("owner", "reception")
  update(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateReservationSchema)) body: UpdateReservationInput,
  ): Promise<ReservationDetail> {
    return this.reservations.update(session.hotel.id, id, body);
  }

  /** Acciones con nombre propio en vez de un PATCH genérico: cada una tiene sus reglas. */
  @Post(":id/move")
  @Roles("owner", "reception")
  @HttpCode(200)
  move(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(moveReservationSchema)) body: MoveReservationInput,
  ): Promise<ReservationDetail> {
    return this.reservations.move(session.hotel.id, id, body);
  }

  @Post(":id/cancel")
  @Roles("owner", "reception")
  @HttpCode(200)
  cancel(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ReservationDetail> {
    return this.reservations.cancel(session.hotel.id, id);
  }
}

@Controller("planning")
export class PlanningController {
  constructor(private readonly planning: PlanningService) {}

  /** GET /api/planning?from=2026-12-22&to=2027-01-04 (máximo 62 días) */
  @Get()
  get(
    @CurrentSession() session: SessionContext,
    @Query(new ZodValidationPipe(planningQuerySchema)) query: PlanningQuery,
  ): Promise<Planning> {
    return this.planning.get(session.hotel.id, query);
  }
}
