import type {
  InvitationLink,
  PlatformHotel,
  PlatformInvitation,
  PlatformInviteInput,
  SuspendHotelInput,
} from "@hostaria/shared";
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { and, desc, eq, sql } from "drizzle-orm";
import { monthSpend } from "../ai/aiUsage.service.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ChannelOutbox } from "../channels/channelOutbox.js";
import { apiError } from "../common/apiError.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { withHotel } from "../db/hotelScope.js";
import {
  hotelInvitations,
  hotelOnboarded,
  hotels,
  memberships,
  reservations,
  rooms,
  roomTypes,
  sessions,
} from "../db/schema.js";
import { InvitationMailer } from "../onboarding/invitationMail.js";
import { InvitationsService } from "../onboarding/invitations.service.js";
import { PlatformEventsService } from "./platformEvents.service.js";
import { PlatformSettingsService } from "./platformSettings.service.js";

/**
 * La consola de hostar.ia. Mira POR ENCIMA de los hoteles (cuántos hay, cómo van), así que
 * usa la conexión propietaria: el RLS solo deja ver un hotel cada vez. Por eso aquí no hay
 * datos de huéspedes ni de reservas, solo recuentos: el equipo de la plataforma no necesita
 * más para acompañar un alta, y lo que no se lee no se puede filtrar.
 */
@Injectable()
export class PlatformService {
  constructor(
    @Inject(DB_ROOT) private readonly root: Database,
    private readonly invitations: InvitationsService,
    private readonly mailer: InvitationMailer,
    private readonly settings: PlatformSettingsService,
    private readonly events: PlatformEventsService,
    private readonly outbox: ChannelOutbox,
  ) {}

  async listInvitations(): Promise<PlatformInvitation[]> {
    const rows = await this.root
      .select({
        invitation: hotelInvitations,
        hotel: { id: hotels.id, name: hotels.name },
      })
      .from(hotelInvitations)
      .leftJoin(hotels, eq(hotels.id, hotelInvitations.hotelId))
      .where(eq(hotelInvitations.kind, "hotel"))
      .orderBy(desc(hotelInvitations.createdAt))
      .limit(200);
    const now = Date.now();
    return rows.map(({ invitation, hotel }) => ({
      id: invitation.id,
      email: invitation.email,
      jobTitle: invitation.jobTitle ?? "owner",
      hotelName: invitation.hotelName,
      note: invitation.note,
      status: invitation.usedAt
        ? "used"
        : invitation.expiresAt.getTime() <= now
          ? "expired"
          : "pending",
      expiresAt: invitation.expiresAt.toISOString(),
      createdAt: invitation.createdAt.toISOString(),
      usedAt: invitation.usedAt?.toISOString() ?? null,
      hotel,
    }));
  }

  /** Crear el enlace y mandar el correo van juntos: si el correo falla, el enlace no queda. */
  async invite(input: PlatformInviteInput, adminId: string): Promise<InvitationLink> {
    const { invitationTtlDays } = await this.settings.get();
    return this.root.transaction(async (tx) => {
      const created = await this.invitations.createHotel(
        { ...input, invitedBy: adminId },
        invitationTtlDays,
        tx,
      );
      await this.mailer.hotel(input.email, created.token, created.expiresAt);
      return this.linkOf(created);
    });
  }

  async resend(id: string): Promise<InvitationLink> {
    const { invitationTtlDays } = await this.settings.get();
    return this.root.transaction(async (tx) => {
      const rotated = await this.invitations.rotate(id, { kind: "hotel" }, invitationTtlDays, tx);
      await this.mailer.hotel(rotated.email, rotated.token, rotated.expiresAt);
      return this.linkOf(rotated);
    });
  }

  revoke(id: string) {
    return this.invitations.revoke(id, { kind: "hotel" });
  }

  /**
   * Los recuentos de habitaciones y reservas se piden ENTRANDO en cada hotel (withHotel): esas
   * tablas tienen el RLS forzado, que frena hasta a la conexión propietaria. Es a propósito: ni
   * la consola puede leer datos de varios hoteles en una consulta. Un hotel tras otro, solo
   * para contar; con cientos de hoteles sigue siendo rápido (una consulta pequeña por hotel).
   */
  async hotels(): Promise<PlatformHotel[]> {
    const rows = await this.root
      .select({
        id: hotels.id,
        name: hotels.name,
        createdAt: hotels.createdAt,
        onboarded: hotelOnboarded,
        suspendedAt: hotels.suspendedAt,
        suspensionReason: hotels.suspensionReason,
        channelConnected: sql<boolean>`${hotels.channexPropertyId} is not null`,
        members: sql<number>`(select count(*)::int from ${memberships} where ${memberships.hotelId} = ${hotels.id})`,
      })
      .from(hotels)
      .orderBy(desc(hotels.createdAt));
    const result: PlatformHotel[] = [];
    for (const row of rows) {
      const counts = await withHotel(this.root, row.id, async (tx) => {
        const [count] = await tx
          .select({
            rooms: sql<number>`(select count(*)::int from ${rooms})`,
            reservations: sql<number>`(select count(*)::int from ${reservations})`,
          })
          .from(sql`(select 1) as one`);
        return {
          ...(count ?? { rooms: 0, reservations: 0 }),
          aiSpentMicros: await monthSpend(tx, row.id),
        };
      });
      result.push({
        ...row,
        ...counts,
        createdAt: row.createdAt.toISOString(),
        suspendedAt: row.suspendedAt?.toISOString() ?? null,
      });
    }
    return result;
  }

  /**
   * Dar de baja: no se borra nada. En la misma transacción el hotel queda marcado, se cierran
   * todas las sesiones abiertas en él y se apunta en el registro. Después, los portales reciben
   * el año entero sin habitaciones libres, para que dejen de vender.
   */
  async suspend(id: string, input: SuspendHotelInput, actor: Pick<SessionContext, "user">) {
    const hotel = await this.root.transaction(async (tx) => {
      const [current] = await tx
        .select({ id: hotels.id, name: hotels.name, suspendedAt: hotels.suspendedAt })
        .from(hotels)
        .where(eq(hotels.id, id))
        .for("update");
      if (!current) throw new NotFoundException(apiError("notFound", "Ese hotel no existe"));
      if (current.suspendedAt) {
        throw new ConflictException(apiError("alreadySuspended", "Ese hotel ya está de baja"));
      }
      if (!sameName(input.confirmName, current.name)) {
        throw new UnprocessableEntityException(
          apiError("confirmMismatch", "El nombre no coincide con el del hotel"),
        );
      }
      await tx
        .update(hotels)
        .set({ suspendedAt: new Date(), suspensionReason: input.reason })
        .where(eq(hotels.id, id));
      await tx.delete(sessions).where(eq(sessions.hotelId, id));
      await this.events.record(actor, "hotel_suspended", current.name, input.reason, tx);
      return current;
    });
    await this.resyncPortals(hotel.id);
  }

  /** Reactivar: vuelve a entrar su equipo y los portales reciben otra vez lo que hay libre. */
  async reactivate(id: string, actor: Pick<SessionContext, "user">) {
    const hotel = await this.root.transaction(async (tx) => {
      const [current] = await tx
        .select({ id: hotels.id, name: hotels.name, suspendedAt: hotels.suspendedAt })
        .from(hotels)
        .where(eq(hotels.id, id))
        .for("update");
      if (!current) throw new NotFoundException(apiError("notFound", "Ese hotel no existe"));
      if (!current.suspendedAt) {
        throw new ConflictException(apiError("notSuspended", "Ese hotel no está de baja"));
      }
      await tx
        .update(hotels)
        .set({ suspendedAt: null, suspensionReason: null })
        .where(eq(hotels.id, id));
      await this.events.record(actor, "hotel_reactivated", current.name, null, tx);
      return current;
    });
    await this.resyncPortals(hotel.id);
  }

  /** Vuelve a mandar el año de cada tipo. El envío lee si el hotel está de baja (0 libres). */
  private resyncPortals(hotelId: string) {
    return withHotel(this.root, hotelId, async (tx) => {
      const types = await tx
        .select({ id: roomTypes.id })
        .from(roomTypes)
        .where(and(eq(roomTypes.hotelId, hotelId), eq(roomTypes.active, true)));
      for (const type of types) await this.outbox.markHorizon(tx, hotelId, type.id);
    });
  }

  private linkOf(invitation: { id: string; token: string; expiresAt: Date }): InvitationLink {
    return {
      id: invitation.id,
      link: this.mailer.link(invitation.token),
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }
}

/** Sin distinguir mayúsculas, acentos ni espacios de más: lo que importa es la intención. */
const sameName = (typed: string, name: string) => {
  const clean = (text: string) =>
    text
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  return clean(typed) === clean(name);
};
