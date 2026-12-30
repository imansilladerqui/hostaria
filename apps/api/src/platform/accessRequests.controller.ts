import { type AccessRequestInput, accessRequestInputSchema } from "@hostaria/shared";
import { Body, Controller, HttpCode, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { Public } from "../auth/decorators.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { AccessRequestsService } from "./accessRequests.service.js";

/** El formulario «Pide tu alta» de la landing. Público: quien lo usa aún no tiene cuenta. */
@Controller("access-requests")
@Public()
export class AccessRequestsController {
  constructor(private readonly requests: AccessRequestsService) {}

  /** 202 siempre que el formulario sea válido: la respuesta no revela si el email ya existía. */
  @Post()
  @HttpCode(202)
  async submit(
    @Req() request: Request,
    @Body(new ZodValidationPipe(accessRequestInputSchema)) body: AccessRequestInput,
  ) {
    await this.requests.submit(body, request.ip ?? "desconocida");
  }
}
