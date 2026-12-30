import { type ChannelReconciliation, type ChannelStatus } from "@hostaria/shared";
import { Controller, Get, HttpCode, Post } from "@nestjs/common";
import { CurrentSession, Roles, Support } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ChannelService } from "./channel.service.js";

/** Los portales: solo dirección. */
@Support("config")
@Controller("channel")
@Roles("owner")
export class ChannelController {
  constructor(private readonly channel: ChannelService) {}

  @Get()
  status(@CurrentSession() session: SessionContext): Promise<ChannelStatus> {
    return this.channel.status(session.hotel.id);
  }

  @Post("reconcile")
  @HttpCode(200)
  reconcile(@CurrentSession() session: SessionContext): Promise<ChannelReconciliation> {
    return this.channel.reconcile(session.hotel.id);
  }

  @Post("updates/retry")
  @HttpCode(200)
  retry(@CurrentSession() session: SessionContext): Promise<ChannelStatus> {
    return this.channel.retryFailed(session.hotel.id);
  }
}
