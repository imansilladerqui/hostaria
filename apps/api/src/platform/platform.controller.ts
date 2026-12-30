import {
  type AccessRequest,
  type DismissRequestInput,
  dismissRequestSchema,
  type InvitationLink,
  type InviteFromRequestInput,
  inviteFromRequestSchema,
  type PlatformEvent,
  type PlatformHotel,
  type PlatformInvitation,
  type PlatformInviteInput,
  type PlatformSettings,
  platformInviteSchema,
  platformSettingsSchema,
  type SuspendHotelInput,
  suspendHotelSchema,
} from "@hostaria/shared";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from "@nestjs/common";
import { CurrentSession, PlatformAdmin, WithoutHotel } from "../auth/decorators.js";
import type { AnySession, SessionContext } from "../auth/sessionContext.js";
import { ChannelService } from "../channels/channel.service.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { AccessRequestsService } from "./accessRequests.service.js";
import { PlatformService } from "./platform.service.js";
import { PlatformEventsService } from "./platformEvents.service.js";
import { PlatformSettingsService } from "./platformSettings.service.js";
import { SupportService } from "./support.service.js";

/**
 * La consola de la plataforma (/plataforma). Solo el equipo de hostar.ia: el rol en el hotel
 * da igual, lo que cuenta es estar en platform_admins.
 */
@Controller("platform")
@PlatformAdmin()
@WithoutHotel()
export class PlatformController {
  constructor(
    private readonly platform: PlatformService,
    private readonly settings: PlatformSettingsService,
    private readonly requests: AccessRequestsService,
    private readonly events: PlatformEventsService,
    private readonly support: SupportService,
    private readonly channel: ChannelService,
  ) {}

  /**
   * Entra en un hotel como soporte: la misma sesión pasa a trabajar en él, como dirección pero
   * solo para mirar y configurar. Queda en el registro y en los accesos que ve el hotel.
   */
  @Post("hotels/:id/support")
  @HttpCode(204)
  async enterSupport(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentSession() session: AnySession,
  ): Promise<void> {
    await this.support.enter(id, session);
  }

  /** Sale del modo soporte: la sesión vuelve a su hotel (o a solo la consola). */
  @Delete("support")
  @HttpCode(204)
  async exitSupport(@CurrentSession() session: AnySession): Promise<void> {
    await this.support.exit(session);
  }

  /** Lo que ha hecho el equipo de la plataforma, lo último primero. */
  @Get("events")
  listEvents(): Promise<PlatformEvent[]> {
    return this.events.list();
  }

  @Get("access-requests")
  accessRequests(): Promise<AccessRequest[]> {
    return this.requests.list();
  }

  @Post("access-requests/:id/invite")
  @HttpCode(201)
  async inviteFromRequest(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(inviteFromRequestSchema)) body: InviteFromRequestInput,
  ): Promise<InvitationLink> {
    const link = await this.requests.invite(id, body.jobTitle, session.user.id);
    await this.events.record(session, "request_invited", await this.events.requestTarget(id));
    return link;
  }

  @Post("access-requests/:id/dismiss")
  @HttpCode(204)
  async dismissRequest(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    // Sin cuerpo: solo se archiva, sin correo (como antes).
    @Body(new ZodValidationPipe(dismissRequestSchema.prefault({}))) body: DismissRequestInput,
  ) {
    await this.requests.dismiss(id, session.user.id, body);
    await this.events.record(session, "request_dismissed", await this.events.requestTarget(id));
  }

  @Get("invitations")
  invitations(): Promise<PlatformInvitation[]> {
    return this.platform.listInvitations();
  }

  @Post("invitations")
  @HttpCode(201)
  async invite(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(platformInviteSchema)) body: PlatformInviteInput,
  ): Promise<InvitationLink> {
    const link = await this.platform.invite(body, session.user.id);
    await this.events.record(session, "hotel_invited", await this.events.invitationTarget(link.id));
    return link;
  }

  @Post("invitations/:id/resend")
  @HttpCode(200)
  async resend(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<InvitationLink> {
    const link = await this.platform.resend(id);
    await this.events.record(session, "invitation_resent", await this.events.invitationTarget(id));
    return link;
  }

  @Delete("invitations/:id")
  @HttpCode(204)
  async revoke(@CurrentSession() session: SessionContext, @Param("id", ParseUUIDPipe) id: string) {
    const target = await this.events.invitationTarget(id);
    await this.platform.revoke(id);
    await this.events.record(session, "invitation_revoked", target);
  }

  @Get("hotels")
  hotels(): Promise<PlatformHotel[]> {
    return this.platform.hotels();
  }

  /** Dar de baja: nadie del hotel entra y deja de vender. No se borra nada. */
  @Post("hotels/:id/suspend")
  @HttpCode(204)
  async suspend(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(suspendHotelSchema)) body: SuspendHotelInput,
  ) {
    await this.platform.suspend(id, body, session);
  }

  @Post("hotels/:id/reactivate")
  @HttpCode(204)
  async reactivate(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.platform.reactivate(id, session);
  }

  /** Crea su propiedad en Channex y le manda el año. Repetirlo no crea otra. */
  @Post("hotels/:id/channel")
  @HttpCode(204)
  async connectChannel(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const { name } = await this.channel.connect(id);
    await this.events.record(session, "hotel_channel_connected", name);
  }

  @Get("settings")
  getSettings(): Promise<PlatformSettings> {
    return this.settings.get();
  }

  @Put("settings")
  async updateSettings(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(platformSettingsSchema)) body: PlatformSettings,
  ): Promise<PlatformSettings> {
    const before = await this.settings.get();
    const after = await this.settings.update(body, session.user.id);
    const changed = settingsDiff(before, after);
    if (changed)
      await this.events.record(session, "settings_updated", "Ajustes de la plataforma", changed);
    return after;
  }
}

const SETTING_LABELS: Record<keyof PlatformSettings, string> = {
  invitationTtlDays: "Plazo de los enlaces",
  mailFromName: "Remitente",
  inviteMessage: "Texto del correo",
  announcement: "Aviso",
  aiMonthlyCents: "IA al mes por hotel (céntimos de dólar)",
  aiDailyQuestions: "Preguntas a la IA por persona y día",
  aiDailyReviews: "Revisiones por hotel y día",
};

/** «Plazo de los enlaces: 7 → 10 · Aviso: (vacío) → Mantenimiento el domingo». */
const settingsDiff = (before: PlatformSettings, after: PlatformSettings) => {
  const show = (value: unknown) => {
    const text = String(value);
    if (!text) return "(vacío)";
    return text.length > 60 ? `${text.slice(0, 57)}…` : text;
  };
  const changes = (Object.keys(SETTING_LABELS) as (keyof PlatformSettings)[])
    .filter((key) => before[key] !== after[key])
    .map((key) => `${SETTING_LABELS[key]}: ${show(before[key])} → ${show(after[key])}`);
  return changes.length > 0 ? changes.join(" · ") : null;
};
