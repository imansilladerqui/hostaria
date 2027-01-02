import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Put } from "@nestjs/common";
import { z } from "zod";
import { CurrentActor } from "../../kernel/http/access.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ZodPipe } from "../../kernel/http/zodPipe.js";
import { BudgetsService } from "./budgets.service.js";

const changeSchema = z
  .object({
    enabled: z.boolean().optional(),
    limitUsd: z.coerce.number().min(0).max(1000).optional(),
  })
  .refine((change) => Object.values(change).some((value) => value !== undefined), {
    message: "Nothing to change",
  });

/** Platform administrators, in the browser only. */
@Controller("api/assistant/budgets")
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

  @Get()
  month(@CurrentActor() actor: Actor) {
    return this.budgets.month(actor);
  }

  @Put(":hotelId")
  @HttpCode(204)
  async set(
    @CurrentActor() actor: Actor,
    @Param("hotelId", ParseUUIDPipe) hotelId: string,
    @Body(new ZodPipe(changeSchema)) body: z.infer<typeof changeSchema>,
  ) {
    await this.budgets.set(actor, hotelId, body);
  }
}
