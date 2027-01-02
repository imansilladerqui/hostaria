import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import { z } from "zod";
import { CurrentActor } from "../../kernel/http/access.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ZodPipe } from "../../kernel/http/zodPipe.js";
import { NDJSON, streamAnswer } from "./answerStream.js";
import { AssistantService } from "./assistant.service.js";
import { openFormSchema } from "./forms.js";
import { MAX_NOTE_CHARS, MemoriesService } from "./memories.service.js";

const questionSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  conversationId: z.uuid().optional(),
  form: openFormSchema.optional(),
});

const noteSchema = z.object({ note: z.string().trim().min(3).max(MAX_NOTE_CHARS) });

/** The chat of the people of a hotel. Browser only, like everything without an `@Access`. */
@Controller("api/hotels/:hotelId/assistant")
export class AssistantController {
  constructor(
    private readonly assistant: AssistantService,
    private readonly memories: MemoriesService,
  ) {}

  @Post("memories")
  remember(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(noteSchema)) body: z.infer<typeof noteSchema>,
  ) {
    return this.memories.add(actor, hotelId, body.note);
  }

  @Delete("memories/:id")
  @HttpCode(204)
  async forget(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.memories.remove(actor, hotelId, id);
  }

  @Get()
  overview(@CurrentActor() actor: Actor, @Param("hotelId", ParseUUIDPipe) hotelId: string) {
    return this.assistant.overview(actor, hotelId);
  }

  @Get("status")
  status(@CurrentActor() actor: Actor, @Param("hotelId", ParseUUIDPipe) hotelId: string) {
    return this.assistant.status(actor, hotelId);
  }

  @Get("conversations/:id")
  messages(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.assistant.messages(actor, hotelId, id);
  }

  @Delete("conversations/:id")
  @HttpCode(204)
  async remove(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.assistant.remove(actor, hotelId, id);
  }

  @Post("messages")
  @HttpCode(200)
  async ask(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(questionSchema)) body: z.infer<typeof questionSchema>,
    @Headers("accept") accept: string | undefined,
    @Res() response: Response,
  ) {
    // Words as they come for who asks for them; the whole answer for everyone else.
    if (!accept?.includes(NDJSON)) {
      response.json(await this.assistant.ask(actor, hotelId, body));
      return;
    }
    await streamAnswer(response, (listener) => this.assistant.ask(actor, hotelId, body, listener));
  }
}
