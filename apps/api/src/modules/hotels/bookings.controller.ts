import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from "@nestjs/common";
import { Access, CurrentActor } from "../../kernel/http/access.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ZodPipe } from "../../kernel/http/zodPipe.js";
import {
  type BookingInput,
  bookingSchema,
  type ChargeInput,
  type CheckInInput,
  chargeSchema,
  checkInSchema,
  type ExtendInput,
  extendSchema,
  type GuestInput,
  guestSchema,
  type MoveInput,
  moveSchema,
  type PaymentInput,
  paymentSchema,
  type RecordsInput,
  recordsSchema,
} from "./booking.js";
import { BookingsService } from "./bookings.service.js";
import { RecordsService } from "./records.service.js";

@Controller("api/hotels/:hotelId")
export class BookingsController {
  constructor(
    private readonly desk: BookingsService,
    private readonly records: RecordsService,
  ) {}

  @Access("webOrCli")
  @Get("desk")
  show(@CurrentActor() actor: Actor, @Param("hotelId", ParseUUIDPipe) hotelId: string) {
    return this.desk.desk(actor, hotelId);
  }

  @Access("webOrCli")
  @Post("records")
  add(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(recordsSchema)) body: RecordsInput,
  ) {
    return this.records.add(actor, hotelId, body);
  }

  @Post("guests")
  addGuest(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(guestSchema)) body: GuestInput,
  ) {
    return this.desk.addGuest(actor, hotelId, body);
  }

  @Patch("guests/:id")
  @HttpCode(204)
  async updateGuest(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(guestSchema)) body: GuestInput,
  ) {
    await this.desk.updateGuest(actor, hotelId, id, body);
  }

  @Delete("guests/:id")
  @HttpCode(204)
  async removeGuest(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.desk.removeGuest(actor, hotelId, id);
  }

  @Post("bookings")
  addBooking(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(bookingSchema)) body: BookingInput,
  ) {
    return this.desk.addBooking(actor, hotelId, body);
  }

  @Patch("bookings/:id")
  @HttpCode(204)
  async updateBooking(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(bookingSchema)) body: BookingInput,
  ) {
    await this.desk.updateBooking(actor, hotelId, id, body);
  }

  @Post("bookings/:id/cancel")
  @HttpCode(204)
  async cancel(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.desk.cancelBooking(actor, hotelId, id);
  }

  @Post("bookings/:id/no-show")
  @HttpCode(204)
  async noShow(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.desk.noShow(actor, hotelId, id);
  }

  @Post("bookings/:id/extend")
  @HttpCode(204)
  async extend(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(extendSchema)) body: ExtendInput,
  ) {
    await this.desk.extend(actor, hotelId, id, body);
  }

  @Post("bookings/:id/undo")
  @HttpCode(204)
  async undo(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.desk.undo(actor, hotelId, id);
  }

  @Post("bookings/:id/check-in")
  @HttpCode(204)
  async checkIn(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(checkInSchema)) body: CheckInInput,
  ) {
    await this.desk.checkIn(actor, hotelId, id, body);
  }

  @Post("bookings/:id/move")
  @HttpCode(204)
  async move(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(moveSchema)) body: MoveInput,
  ) {
    await this.desk.move(actor, hotelId, id, body);
  }

  @Post("bookings/:id/leave-today")
  @HttpCode(204)
  async leaveToday(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.desk.leaveToday(actor, hotelId, id);
  }

  @Post("bookings/:id/check-out")
  @HttpCode(204)
  async checkOut(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.desk.checkOut(actor, hotelId, id);
  }

  @Access("webOrCli")
  @Get("bookings/:id/account")
  account(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.desk.account(actor, hotelId, id);
  }

  @Post("bookings/:id/charges")
  addCharge(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(chargeSchema)) body: ChargeInput,
  ) {
    return this.desk.addCharge(actor, hotelId, id, body);
  }

  @Post("bookings/:id/payments")
  addPayment(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(paymentSchema)) body: PaymentInput,
  ) {
    return this.desk.addPayment(actor, hotelId, id, body);
  }

  @Delete("bookings/:id/charges/:line")
  @HttpCode(204)
  async removeCharge(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("line", ParseUUIDPipe) line: string,
  ) {
    await this.desk.removeLine(actor, hotelId, id, "charge", line);
  }

  @Delete("bookings/:id/payments/:line")
  @HttpCode(204)
  async removePayment(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("line", ParseUUIDPipe) line: string,
  ) {
    await this.desk.removeLine(actor, hotelId, id, "payment", line);
  }
}
