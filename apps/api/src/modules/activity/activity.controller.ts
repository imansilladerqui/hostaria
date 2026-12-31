import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { z } from "zod";
import { CurrentActor } from "../../kernel/http/access.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ZodPipe } from "../../kernel/http/zodPipe.js";
import { ActivityService } from "./activity.service.js";

const pageSchema = z.object({ before: z.iso.datetime().optional() });

// Proposals are only seen and decided on screen: no token reaches these routes.
@Controller("api")
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get("proposals")
  proposals(@CurrentActor() actor: Actor) {
    return this.activity.pending(actor.user.id);
  }

  @Post("proposals/:id/confirm")
  @HttpCode(204)
  confirm(@CurrentActor() actor: Actor, @Param("id", ParseUUIDPipe) id: string) {
    return this.activity.decide(actor, id, "confirmed");
  }

  @Post("proposals/:id/reject")
  @HttpCode(204)
  reject(@CurrentActor() actor: Actor, @Param("id", ParseUUIDPipe) id: string) {
    return this.activity.decide(actor, id, "rejected");
  }

  @Get("activity")
  recent(
    @CurrentActor() actor: Actor,
    @Query(new ZodPipe(pageSchema)) { before }: z.infer<typeof pageSchema>,
  ) {
    return this.activity.recent(actor.user.id, before ? new Date(before) : undefined);
  }
}
