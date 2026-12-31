import { Controller, Get } from "@nestjs/common";
import { CurrentActor } from "../../kernel/http/access.js";
import type { Actor } from "../../kernel/http/actor.js";
import { OverviewService } from "./overview.service.js";

@Controller("api/overview")
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get()
  show(@CurrentActor() actor: Actor) {
    return this.overview.show(actor);
  }
}
