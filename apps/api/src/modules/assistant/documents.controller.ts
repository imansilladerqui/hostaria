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
import { z } from "zod";
import { CurrentActor } from "../../kernel/http/access.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ZodPipe } from "../../kernel/http/zodPipe.js";
import { type DocumentInput, DocumentsService } from "./documents.service.js";

const documentSchema = z.object({
  title: z.string().trim().min(2).max(120),
  content: z.string().trim().min(1).max(20_000),
  forGuests: z.boolean().default(false),
});

/** Browser only, like everything without an `@Access`. */
@Controller("api/hotels/:hotelId/documents")
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  list(@CurrentActor() actor: Actor, @Param("hotelId", ParseUUIDPipe) hotelId: string) {
    return this.documents.list(actor, hotelId);
  }

  @Post()
  create(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(documentSchema)) body: DocumentInput,
  ) {
    return this.documents.save(actor, hotelId, body);
  }

  @Patch(":id")
  update(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(documentSchema)) body: DocumentInput,
  ) {
    return this.documents.save(actor, hotelId, body, id);
  }

  @Delete(":id")
  @HttpCode(204)
  async remove(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.documents.remove(actor, hotelId, id);
  }
}
