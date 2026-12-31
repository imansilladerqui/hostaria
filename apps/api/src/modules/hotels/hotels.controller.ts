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
import { type HotelInput, hotelSchema, type StaffInput, staffSchema } from "./hotel.js";
import { HotelsService } from "./hotels.service.js";
import { StaffService } from "./staff.service.js";

@Controller("api/hotels")
export class HotelsController {
  constructor(
    private readonly hotels: HotelsService,
    private readonly staff: StaffService,
  ) {}

  @Access("webOrCli")
  @Get()
  list(@CurrentActor() actor: Actor) {
    return this.hotels.list(actor);
  }

  @Post()
  create(@CurrentActor() actor: Actor, @Body(new ZodPipe(hotelSchema)) body: HotelInput) {
    return this.hotels.create(actor, body);
  }

  @Access("webOrCli")
  @Get(":id")
  show(@CurrentActor() actor: Actor, @Param("id", ParseUUIDPipe) id: string) {
    return this.staff.team(actor, id);
  }

  @Patch(":id")
  @HttpCode(204)
  async update(
    @CurrentActor() actor: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(hotelSchema)) body: HotelInput,
  ) {
    await this.hotels.update(actor, id, body);
  }

  @Access("webOrCli")
  @Post(":id/staff")
  invite(
    @CurrentActor() actor: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(staffSchema)) body: StaffInput,
  ) {
    return this.staff.invite(actor, id, body);
  }

  @Post(":id/staff/:userId/resend")
  @HttpCode(200)
  resend(
    @CurrentActor() actor: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("userId", ParseUUIDPipe) userId: string,
  ) {
    return this.staff.resend(actor, id, userId);
  }

  @Delete(":id/staff/:userId")
  @HttpCode(204)
  async remove(
    @CurrentActor() actor: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("userId", ParseUUIDPipe) userId: string,
  ) {
    await this.staff.remove(actor, id, userId);
  }
}
