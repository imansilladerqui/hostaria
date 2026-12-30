import {
  type Me,
  type MyHotel,
  type NewHotelInput,
  newHotelSchema,
  type SwitchHotelInput,
  switchHotelSchema,
} from "@hostaria/shared";
import { Body, Controller, Get, HttpCode, Post } from "@nestjs/common";
import { CurrentSession, Roles, Support } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { MyHotelsService } from "./myHotels.service.js";

/**
 * Los hoteles de quien tiene sesión. Cualquier rol puede verlos y cambiar entre ellos: lo que
 * puede HACER en cada uno lo sigue decidiendo su rol en ese hotel, en cada petición.
 */
@Support("blocked")
@Controller("my-hotels")
export class MyHotelsController {
  constructor(private readonly myHotels: MyHotelsService) {}

  @Get()
  list(@CurrentSession() session: SessionContext): Promise<MyHotel[]> {
    return this.myHotels.list(session);
  }

  /**
   * Da de alta otro hotel con la misma cuenta y entra en él, para hacer su Bienvenida. Solo
   * dirección: abrir un hotel es cosa de quien dirige el actual, no de recepción.
   */
  @Post()
  @Roles("owner")
  @HttpCode(201)
  create(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(newHotelSchema)) body: NewHotelInput,
  ): Promise<Me> {
    return this.myHotels.create(session, body);
  }

  @Post("current")
  @HttpCode(200)
  switch(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(switchHotelSchema)) body: SwitchHotelInput,
  ): Promise<Me> {
    return this.myHotels.switch(session, body.hotelId);
  }
}
