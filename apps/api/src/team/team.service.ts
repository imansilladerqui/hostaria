import type { InvitationLink, Role, Team, TeamInviteInput } from "@hostaria/shared";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import type { SessionContext } from "../auth/sessionContext.js";
import { apiError } from "../common/apiError.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { hotelInvitations, memberships, sessions, users } from "../db/schema.js";
import { InvitationMailer } from "../onboarding/invitationMail.js";
import { InvitationsService } from "../onboarding/invitations.service.js";
import { PlatformSettingsService } from "../platform/platformSettings.service.js";

/**
 * El equipo de un hotel. Dar y quitar acceso es justo lo que el rol de la app NO puede hacer
 * (migración 0011): un fallo en cualquier otra pantalla no debe poder colar a alguien en un
 * hotel. Por eso va con la conexión propietaria, y cada consulta lleva el hotel de la sesión
 * escrito a mano. Solo la dirección llega aquí (lo comprueba el controlador).
 */
@Injectable()
export class TeamService {
  constructor(
    @Inject(DB_ROOT) private readonly root: Database,
    private readonly invitations: InvitationsService,
    private readonly mailer: InvitationMailer,
    private readonly settings: PlatformSettingsService,
  ) {}

  async get(session: SessionContext): Promise<Team> {
    const hotelId = session.hotel.id;
    const members = await this.root
      .select({
        userId: users.id,
        name: users.name,
        email: users.email,
        role: memberships.role,
        jobTitle: memberships.jobTitle,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.hotelId, hotelId))
      .orderBy(asc(memberships.createdAt));
    const invitations = await this.root
      .select({
        id: hotelInvitations.id,
        email: hotelInvitations.email,
        role: hotelInvitations.role,
        expiresAt: hotelInvitations.expiresAt,
        createdAt: hotelInvitations.createdAt,
      })
      .from(hotelInvitations)
      .where(
        and(
          eq(hotelInvitations.kind, "team"),
          eq(hotelInvitations.hotelId, hotelId),
          isNull(hotelInvitations.usedAt),
        ),
      )
      .orderBy(desc(hotelInvitations.createdAt));
    const now = Date.now();
    return {
      members: members.map((member) => ({ ...member, you: member.userId === session.user.id })),
      invitations: invitations.map((invitation) => ({
        ...invitation,
        expiresAt: invitation.expiresAt.toISOString(),
        createdAt: invitation.createdAt.toISOString(),
        expired: invitation.expiresAt.getTime() <= now,
      })),
    };
  }

  async invite(session: SessionContext, input: TeamInviteInput): Promise<InvitationLink> {
    const { invitationTtlDays } = await this.settings.get();
    return this.root.transaction(async (tx) => {
      const created = await this.invitations.createTeam(
        {
          hotelId: session.hotel.id,
          email: input.email,
          role: input.role,
          invitedBy: session.user.id,
        },
        invitationTtlDays,
        tx,
      );
      await this.mailer.team(input.email, created.token, created.expiresAt, {
        hotelName: session.hotel.name,
        inviterName: session.user.name,
        role: input.role,
      });
      return this.linkOf(created);
    });
  }

  async resend(session: SessionContext, id: string): Promise<InvitationLink> {
    const { invitationTtlDays } = await this.settings.get();
    return this.root.transaction(async (tx) => {
      const rotated = await this.invitations.rotate(
        id,
        { kind: "team", hotelId: session.hotel.id },
        invitationTtlDays,
        tx,
      );
      await this.mailer.team(rotated.email, rotated.token, rotated.expiresAt, {
        hotelName: session.hotel.name,
        inviterName: session.user.name,
        role: rotated.role,
      });
      return this.linkOf(rotated);
    });
  }

  revoke(session: SessionContext, id: string) {
    return this.invitations.revoke(id, { kind: "team", hotelId: session.hotel.id });
  }

  /**
   * Nadie se cambia el rol ni se quita a sí mismo. Como solo la dirección llega aquí, eso
   * basta para que el hotel nunca se quede sin dirección: siempre queda quien hace el cambio.
   */
  async changeRole(session: SessionContext, userId: string, role: Role) {
    this.notSelf(session, userId);
    const [updated] = await this.root
      .update(memberships)
      .set({ role })
      .where(and(eq(memberships.hotelId, session.hotel.id), eq(memberships.userId, userId)))
      .returning({ userId: memberships.userId });
    if (!updated) throw this.memberNotFound();
  }

  /** Quitar el acceso cierra también sus sesiones en este hotel: deja de entrar en ese momento. */
  async remove(session: SessionContext, userId: string) {
    this.notSelf(session, userId);
    await this.root.transaction(async (tx) => {
      const [removed] = await tx
        .delete(memberships)
        .where(and(eq(memberships.hotelId, session.hotel.id), eq(memberships.userId, userId)))
        .returning({ userId: memberships.userId });
      if (!removed) throw this.memberNotFound();
      await tx
        .delete(sessions)
        .where(and(eq(sessions.hotelId, session.hotel.id), eq(sessions.userId, userId)));
    });
  }

  private notSelf(session: SessionContext, userId: string) {
    if (userId === session.user.id) {
      throw new ConflictException(
        apiError("cannotChangeSelf", "No puedes cambiar tu propio acceso desde aquí"),
      );
    }
  }

  private memberNotFound() {
    return new NotFoundException(apiError("memberNotFound", "Esta persona no está en el equipo"));
  }

  private linkOf(invitation: { id: string; token: string; expiresAt: Date }): InvitationLink {
    return {
      id: invitation.id,
      link: this.mailer.link(invitation.token),
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }
}
