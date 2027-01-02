import { Module } from "@nestjs/common";
import type { Env } from "../config/env.js";
import { ENV } from "../db/tokens.js";
import { AnthropicModelClient } from "./anthropic.js";
import { GuestKnowledge } from "./knowledge.js";
import { MissingModelClient, ModelClient } from "./model.js";
import { Tracer } from "./trace.js";

/** The model every module talks through. Without a key, whoever asks is told it is not connected. */
@Module({
  providers: [
    {
      provide: ModelClient,
      inject: [ENV],
      useFactory: ({ ANTHROPIC_API_KEY }: Env) =>
        ANTHROPIC_API_KEY ? new AnthropicModelClient(ANTHROPIC_API_KEY) : new MissingModelClient(),
    },
    Tracer,
    GuestKnowledge,
  ],
  exports: [ModelClient, Tracer, GuestKnowledge],
})
export class AiModule {}
