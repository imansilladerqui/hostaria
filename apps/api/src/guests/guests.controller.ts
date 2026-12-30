import {
  type CheckInInput,
  checkInSchema,
  type Guest,
  type GuestPage,
  type GuestSummary,
  type GuestsPageQuery,
  type GuestsQuery,
  type GuestUpdate,
  guestsPageQuerySchema,
  guestsQuerySchema,
  guestUpdateSchema,
  type ReservationDetail,
  type ReservationGuests,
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
import { GuestsService } from "./guests.service.js";

/**
 * Datos personales: limpieza no los ve. Dirección y recepción, sí (registran a los viajeros).
 * Es «minimización de datos» (RGPD): cada rol accede solo a lo que necesita para su trabajo.
 */
@Controller()
@Roles("owner", "reception")
export class GuestsController {
  constructor(private readonly guests: GuestsService) {}

  /** GET /api/guests?q=garcia */
  @Get("guests")
  search(
    @CurrentSession() session: SessionContext,
    @Query(new ZodValidationPipe(guestsQuerySchema)) query: GuestsQuery,
  ): Promise<GuestSummary[]> {
    return this.guests.search(session.hotel.id, query.q);
  }

  /** GET /api/guests/page?q&page&size → el registro por páginas, con el total. */
  @Get("guests/page")
  page(
    @CurrentSession() session: SessionContext,
    @Query(new ZodValidationPipe(guestsPageQuerySchema)) query: GuestsPageQuery,
  ): Promise<GuestPage> {
    return this.guests.page(session.hotel.id, query);
  }

  @Get("guests/:id")
  get(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<Guest> {
    return this.guests.get(session.hotel.id, id);
  }

  /** Completa o corrige la ficha fuera del check-in (por ejemplo, el DNI de una reserva importada). */
  @Patch("guests/:id")
  update(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(guestUpdateSchema)) body: GuestUpdate,
  ): Promise<Guest> {
    return this.guests.update(session.hotel.id, id, body);
  }

  @Get("reservations/:id/guests")
  forReservation(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ReservationGuests> {
    return this.guests.forReservation(session.hotel.id, id);
  }

  @Post("reservations/:id/check-in")
  @HttpCode(200)
  checkIn(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(checkInSchema)) body: CheckInInput,
  ): Promise<ReservationDetail> {
    return this.guests.checkIn(session.hotel.id, id, body);
  }

  @Post("reservations/:id/check-out")
  @HttpCode(200)
  checkOut(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ReservationDetail> {
    return this.guests.checkOut(session.hotel.id, id);
  }
}
