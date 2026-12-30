import { type Hotel, type UpdateHotelInput, updateHotelSchema } from "@hostaria/shared";
import { Body, Controller, Get, Patch } from "@nestjs/common";
import { CurrentSession, Roles, Support } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { HotelsService } from "./hotels.service.js";

/**
 * La ruta es /hotel, en singular y sin id: el hotel es siempre el de tu sesión.
 * No existe /hotels/:id, así que no hay id que manipular.
 */
@Support("config")
@Controller("hotel")
export class HotelsController {
  constructor(private readonly hotels: HotelsService) {}

  @Get()
  get(@CurrentSession() session: SessionContext): Promise<Hotel> {
    return this.hotels.get(session.hotel.id);
  }

  @Patch()
  @Roles("owner")
  update(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(updateHotelSchema)) body: UpdateHotelInput,
  ): Promise<Hotel> {
    return this.hotels.update(session.hotel.id, body);
  }
}
