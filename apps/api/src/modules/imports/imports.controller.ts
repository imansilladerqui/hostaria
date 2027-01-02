import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { z } from "zod";
import { CurrentActor } from "../../kernel/http/access.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ZodPipe } from "../../kernel/http/zodPipe.js";
import { type FileInput, type ImportInput, ImportsService } from "./imports.service.js";
import { KINDS } from "./schema.js";

const fileSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  // Below what a request may weigh.
  content: z.string().min(1).max(80_000),
});
const importSchema = fileSchema.extend({
  kind: z.enum(KINDS),
  mapping: z.record(z.string().max(20), z.string().max(200)),
});

/** Browser only, like everything without an `@Access`. */
@Controller("api/hotels/:hotelId/imports")
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Get()
  list(@CurrentActor() actor: Actor, @Param("hotelId", ParseUUIDPipe) hotelId: string) {
    return this.imports.list(actor, hotelId);
  }

  @Get(":id")
  one(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.imports.one(actor, hotelId, id);
  }

  @Post("suggest")
  @HttpCode(200)
  suggest(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(fileSchema)) body: FileInput,
  ) {
    return this.imports.suggest(actor, hotelId, body);
  }

  @Post("preview")
  @HttpCode(200)
  preview(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(importSchema)) body: ImportInput,
  ) {
    return this.imports.preview(actor, hotelId, body);
  }

  @Post()
  confirm(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(importSchema)) body: ImportInput,
  ) {
    return this.imports.confirm(actor, hotelId, body);
  }
}
