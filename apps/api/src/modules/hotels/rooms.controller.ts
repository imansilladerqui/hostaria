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
  Put,
} from "@nestjs/common";
import { Access, CurrentActor } from "../../kernel/http/access.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ZodPipe } from "../../kernel/http/zodPipe.js";
import {
  type CategoryInput,
  categorySchema,
  type NewCategoryInput,
  newCategorySchema,
  type PriceInput,
  priceSchema,
  type RoomInput,
  roomSchema,
} from "./room.js";
import { RoomsService } from "./rooms.service.js";

@Controller("api/hotels/:hotelId")
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Access("webOrCli")
  @Get("inventory")
  inventory(@CurrentActor() actor: Actor, @Param("hotelId", ParseUUIDPipe) hotelId: string) {
    return this.rooms.inventory(actor, hotelId);
  }

  @Post("categories")
  addCategory(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(newCategorySchema)) body: NewCategoryInput,
  ) {
    return this.rooms.addCategory(actor, hotelId, body);
  }

  @Patch("categories/:id")
  @HttpCode(204)
  async updateCategory(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(categorySchema)) body: CategoryInput,
  ) {
    await this.rooms.updateCategory(actor, hotelId, id, body);
  }

  @Delete("categories/:id")
  @HttpCode(204)
  async removeCategory(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.rooms.removeCategory(actor, hotelId, id);
  }

  @Put("categories/:id/price")
  @HttpCode(204)
  async setPrice(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(priceSchema)) body: PriceInput,
  ) {
    await this.rooms.setPrice(actor, hotelId, id, body.price);
  }

  @Post("rooms")
  addRoom(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(roomSchema)) body: RoomInput,
  ) {
    return this.rooms.addRoom(actor, hotelId, body);
  }

  @Patch("rooms/:id")
  @HttpCode(204)
  async updateRoom(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(roomSchema)) body: RoomInput,
  ) {
    await this.rooms.updateRoom(actor, hotelId, id, body);
  }

  @Delete("rooms/:id")
  @HttpCode(204)
  async removeRoom(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.rooms.removeRoom(actor, hotelId, id);
  }
}
