import {
  type CheckinToken,
  checkinTokenSchema,
  type OnlineCheckinInput,
  onlineCheckinSchema,
  type PublicCheckin,
} from "@hostaria/shared";
import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { CurrentSession, Public, Roles } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { CheckinService } from "./checkin.service.js";

@Controller()
export class CheckinController {
  constructor(private readonly checkin: CheckinService) {}

  /** El enlace que recepción copia y manda al huésped. */
  @Post("reservations/:id/checkin-link")
  @HttpCode(200)
  @Roles("owner", "reception")
  link(@CurrentSession() session: SessionContext, @Param("id", ParseUUIDPipe) id: string) {
    return this.checkin.link(session.hotel.id, id);
  }

  /** Público: el token va en el cuerpo para que no quede en ningún registro de direcciones. */
  @Public()
  @Post("public/checkin/open")
  @HttpCode(200)
  open(
    @Req() request: Request,
    @Body(new ZodValidationPipe(checkinTokenSchema)) body: CheckinToken,
  ): Promise<PublicCheckin> {
    return this.checkin.open(body.token, request.ip ?? "desconocida");
  }

  @Public()
  @Post("public/checkin")
  @HttpCode(204)
  submit(
    @Req() request: Request,
    @Body(new ZodValidationPipe(onlineCheckinSchema)) body: OnlineCheckinInput,
  ) {
    return this.checkin.submit(body, request.ip ?? "desconocida");
  }
}
