import {
  type BookingSettings,
  type BookingStatus,
  type CheckinToken,
  type CreateBookingInput,
  type CreatedBooking,
  checkinTokenSchema,
  createBookingSchema,
  type Offer,
  type PublicHotel,
  type StaySearch,
  staySearchSchema,
  type UpdateBookingSettingsInput,
  updateBookingSettingsSchema,
} from "@hostaria/shared";
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { CurrentSession, Public, Roles, Support } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { BookingService } from "./booking.service.js";

/** Ajustes de la reserva online: solo dirección. */
@Support("config")
@Controller("booking")
@Roles("owner")
export class BookingSettingsController {
  constructor(private readonly booking: BookingService) {}

  @Get()
  settings(@CurrentSession() session: SessionContext): Promise<BookingSettings> {
    return this.booking.settings(session.hotel.id);
  }

  @Patch()
  update(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(updateBookingSettingsSchema)) body: UpdateBookingSettingsInput,
  ): Promise<BookingSettings> {
    return this.booking.updateSettings(session.hotel.id, body);
  }

  @Post("payments")
  @HttpCode(200)
  connect(@CurrentSession() session: SessionContext) {
    return this.booking.connectPayments(session.hotel.id, session.user.email);
  }
}

/** La página pública de reservas de un hotel. Sin sesión. */
@Controller("public")
export class PublicBookingController {
  constructor(private readonly booking: BookingService) {}

  @Public()
  @Get("hotels/:slug")
  hotel(@Param("slug") slug: string): Promise<PublicHotel> {
    return this.booking.publicHotel(slug);
  }

  @Public()
  @Post("hotels/:slug/search")
  @HttpCode(200)
  search(
    @Req() request: Request,
    @Param("slug") slug: string,
    @Body(new ZodValidationPipe(staySearchSchema)) body: StaySearch,
  ): Promise<Offer[]> {
    return this.booking.search(slug, body, request.ip ?? "desconocida");
  }

  @Public()
  @Post("hotels/:slug/bookings")
  @HttpCode(201)
  book(
    @Req() request: Request,
    @Param("slug") slug: string,
    @Body(new ZodValidationPipe(createBookingSchema)) body: CreateBookingInput,
  ): Promise<CreatedBooking> {
    return this.booking.book(slug, body, request.ip ?? "desconocida", "web");
  }

  @Public()
  @Post("bookings/status")
  @HttpCode(200)
  status(
    @Body(new ZodValidationPipe(checkinTokenSchema)) body: CheckinToken,
  ): Promise<BookingStatus> {
    return this.booking.status(body.token);
  }
}
