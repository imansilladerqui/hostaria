import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from "@nestjs/common";
import { CurrentActor } from "../../kernel/http/access.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ZodPipe } from "../../kernel/http/zodPipe.js";
import { DeskService } from "./desk.service.js";
import {
  keySchema,
  linkSchema,
  logoSchema,
  type SettingsInput,
  settingsSchema,
} from "./traveller.js";

/** From the screen only: no terminal or AI reads travellers' documents. */
@Controller("api/hotels/:hotelId/checkin")
export class DeskController {
  constructor(private readonly desk: DeskService) {}

  @Get()
  overview(@CurrentActor() actor: Actor, @Param("hotelId", ParseUUIDPipe) hotelId: string) {
    return this.desk.overview(actor, hotelId);
  }

  @Put("settings")
  @HttpCode(204)
  async configure(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(settingsSchema)) body: SettingsInput,
  ) {
    await this.desk.configure(actor, hotelId, body);
  }

  @Put("logo")
  @HttpCode(204)
  async setLogo(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(logoSchema)) body: { image: string },
  ) {
    await this.desk.setLogo(actor, hotelId, body.image);
  }

  @Delete("logo")
  @HttpCode(204)
  async removeLogo(@CurrentActor() actor: Actor, @Param("hotelId", ParseUUIDPipe) hotelId: string) {
    await this.desk.setLogo(actor, hotelId, null);
  }

  @Post("keys")
  createKey(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(keySchema)) body: { name: string },
  ) {
    return this.desk.createKey(actor, hotelId, body.name);
  }

  @Delete("keys/:id")
  @HttpCode(204)
  async removeKey(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.desk.removeKey(actor, hotelId, id);
  }

  @Get(":bookingId")
  registration(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("bookingId", ParseUUIDPipe) bookingId: string,
  ) {
    return this.desk.registration(actor, hotelId, bookingId);
  }

  @Post(":bookingId/link")
  @HttpCode(200)
  share(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("bookingId", ParseUUIDPipe) bookingId: string,
    @Body(new ZodPipe(linkSchema)) body: { send: boolean },
  ) {
    return this.desk.share(actor, hotelId, bookingId, body.send);
  }
}
