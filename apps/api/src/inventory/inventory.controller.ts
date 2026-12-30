import {
  type CreateRoomInput,
  type CreateRoomTypeInput,
  createRoomSchema,
  createRoomTypeSchema,
  type Room,
  type RoomType,
  type UpdateRoomInput,
  type UpdateRoomTypeInput,
  updateRoomSchema,
  updateRoomTypeSchema,
} from "@hostaria/shared";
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
import { CurrentSession, Roles, Support } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { RoomsService } from "./rooms.service.js";
import { RoomTypesService } from "./roomTypes.service.js";

/** Leer: cualquier rol del hotel. Cambiar la configuración: solo dirección. */
@Support("config")
@Controller("room-types")
export class RoomTypesController {
  constructor(private readonly roomTypes: RoomTypesService) {}

  @Get()
  list(@CurrentSession() session: SessionContext): Promise<RoomType[]> {
    return this.roomTypes.list(session.hotel.id);
  }

  @Post()
  @Roles("owner")
  create(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(createRoomTypeSchema)) body: CreateRoomTypeInput,
  ): Promise<RoomType> {
    return this.roomTypes.create(session.hotel.id, body);
  }

  @Patch(":id")
  @Roles("owner")
  update(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateRoomTypeSchema)) body: UpdateRoomTypeInput,
  ): Promise<RoomType> {
    return this.roomTypes.update(session.hotel.id, id, body);
  }

  @Delete(":id")
  @Roles("owner")
  @HttpCode(204)
  remove(@CurrentSession() session: SessionContext, @Param("id", ParseUUIDPipe) id: string) {
    return this.roomTypes.remove(session.hotel.id, id);
  }
}

@Support("config")
@Controller("rooms")
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  list(@CurrentSession() session: SessionContext): Promise<Room[]> {
    return this.rooms.list(session.hotel.id);
  }

  @Post()
  @Roles("owner")
  create(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(createRoomSchema)) body: CreateRoomInput,
  ): Promise<Room> {
    return this.rooms.create(session.hotel.id, body);
  }

  @Patch(":id")
  @Roles("owner")
  update(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateRoomSchema)) body: UpdateRoomInput,
  ): Promise<Room> {
    return this.rooms.update(session.hotel.id, id, body);
  }

  @Delete(":id")
  @Roles("owner")
  @HttpCode(204)
  remove(@CurrentSession() session: SessionContext, @Param("id", ParseUUIDPipe) id: string) {
    return this.rooms.remove(session.hotel.id, id);
  }
}
