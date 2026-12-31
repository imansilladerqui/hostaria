import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Put,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import { z } from "zod";
import { BeforeSecondFactor, CurrentActor } from "../../../kernel/http/access.js";
import type { Actor } from "../../../kernel/http/actor.js";
import { ZodPipe } from "../../../kernel/http/zodPipe.js";
import { AvatarsService } from "../avatars.service.js";

const avatarSchema = z.object({ image: z.base64().max(27_000) });

/** Each person's own photo. Browser only, like everything without an `@Access`. */
@Controller("api/me/avatar")
export class AvatarController {
  constructor(private readonly avatars: AvatarsService) {}

  // Their own photo is part of the frame around the screen where the passkey is added.
  @BeforeSecondFactor()
  @Get()
  async show(@CurrentActor() actor: Actor, @Res() response: Response) {
    const image = await this.avatars.imageOf(actor.user.id);
    if (!image) {
      throw new HttpException({ code: "notFound", message: "Not found" }, HttpStatus.NOT_FOUND);
    }
    response.set("Cache-Control", "private, max-age=31536000, immutable").type("jpeg").send(image);
  }

  @Put()
  @HttpCode(204)
  save(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(avatarSchema)) body: z.infer<typeof avatarSchema>,
  ) {
    return this.avatars.save(actor, body.image);
  }

  @Delete()
  @HttpCode(204)
  remove(@CurrentActor() actor: Actor) {
    return this.avatars.remove(actor);
  }
}
