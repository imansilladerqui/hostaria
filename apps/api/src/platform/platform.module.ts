import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { ChannelModule } from "../channels/channel.module.js";
import { ENV } from "../config/config.module.js";
import type { Env } from "../config/env.js";
import { OnboardingModule } from "../onboarding/onboarding.module.js";
import { AccessRequestsController } from "./accessRequests.controller.js";
import { AccessRequestsService } from "./accessRequests.service.js";
import { HUMAN_CHECK, type HumanCheck, NoHumanCheck, TurnstileCheck } from "./humanCheck.js";
import { PlatformController } from "./platform.controller.js";
import { PlatformService } from "./platform.service.js";
import { PlatformEventsService } from "./platformEvents.service.js";
import { SupportService } from "./support.service.js";
import { SupportAccessesController } from "./supportAccesses.controller.js";
import { SupportChangesInterceptor } from "./supportChanges.interceptor.js";

@Module({
  imports: [OnboardingModule, ChannelModule],
  controllers: [PlatformController, AccessRequestsController, SupportAccessesController],
  providers: [
    PlatformService,
    AccessRequestsService,
    PlatformEventsService,
    SupportService,
    {
      provide: HUMAN_CHECK,
      inject: [ENV],
      useFactory: (env: Env): HumanCheck =>
        env.TURNSTILE_SECRET_KEY
          ? new TurnstileCheck(env.TURNSTILE_SECRET_KEY)
          : new NoHumanCheck(),
    },
    { provide: APP_INTERCEPTOR, useClass: SupportChangesInterceptor },
  ],
  exports: [SupportService, PlatformEventsService],
})
export class PlatformModule {}
