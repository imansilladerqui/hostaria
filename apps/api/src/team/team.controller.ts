import {
  type InvitationLink,
  type MemberRoleInput,
  memberRoleSchema,
  type Team,
  type TeamInviteInput,
  teamInviteSchema,
} from "@hostaria/shared";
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
import { CurrentSession, Roles, Support } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { TeamService } from "./team.service.js";

/** El equipo del hotel (Ajustes → Equipo). Solo dirección: decide quién entra y con qué rol. */
@Support("config")
@Controller("team")
@Roles("owner")
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Get()
  get(@CurrentSession() session: SessionContext): Promise<Team> {
    return this.team.get(session);
  }

  @Post("invitations")
  @HttpCode(201)
  invite(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(teamInviteSchema)) body: TeamInviteInput,
  ): Promise<InvitationLink> {
    return this.team.invite(session, body);
  }

  @Post("invitations/:id/resend")
  @HttpCode(200)
  resend(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<InvitationLink> {
    return this.team.resend(session, id);
  }

  @Delete("invitations/:id")
  @HttpCode(204)
  async revoke(@CurrentSession() session: SessionContext, @Param("id", ParseUUIDPipe) id: string) {
    await this.team.revoke(session, id);
  }

  @Patch("members/:userId")
  @HttpCode(204)
  async changeRole(
    @CurrentSession() session: SessionContext,
    @Param("userId", ParseUUIDPipe) userId: string,
    @Body(new ZodValidationPipe(memberRoleSchema)) body: MemberRoleInput,
  ) {
    await this.team.changeRole(session, userId, body.role);
  }

  @Delete("members/:userId")
  @HttpCode(204)
  async remove(
    @CurrentSession() session: SessionContext,
    @Param("userId", ParseUUIDPipe) userId: string,
  ) {
    await this.team.remove(session, userId);
  }
}
