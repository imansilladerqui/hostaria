import type { SupportAccess } from "@hostaria/shared";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { AnySession } from "../auth/sessionContext.js";
import { apiError } from "../common/apiError.js";
import { type Database, DB, DB_ROOT } from "../db/client.js";
import { hotels, sessions, supportAccesses } from "../db/schema.js";
import { PlatformEventsService } from "./platformEvents.service.js";

/** Qué se tocó, en palabras: el registro lo lee una persona, no un programa. */
const AREAS: [prefix: string, label: string][] = [
  ["/api/hotel", "Ajustes del hotel"],
  ["/api/room-types", "Tipos de habitación"],
  ["/api/rooms", "Habitaciones"],
  ["/api/integrations", "Integraciones"],
  ["/api/team", "Equipo"],
  ["/api/onboarding", "Bienvenida"],
  ["/api/channel", "Portales"],
];
const VERBS: Record<string, string> = {
  POST: "crear o ejecutar",
  PUT: "guardar",
  PATCH: "cambiar",
  DELETE: "borrar",
};

const describeChange = (method: string, path: string) => {
  const area = AREAS.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  return `${area?.[1] ?? path} · ${VERBS[method] ?? method}`;
};

/**
 * El modo soporte: no hay cuenta de soporte; es la sesión del propio admin la que pasa a
 * trabajar dentro de un hotel (sessions.support_hotel_id). Cada entrada, salida y cambio queda
 * en el registro de la plataforma, y el hotel ve sus accesos en Ajustes.
 */
@Injectable()
export class SupportService {
  constructor(
    @Inject(DB_ROOT) private readonly root: Database,
    @Inject(DB) private readonly db: Database,
    private readonly events: PlatformEventsService,
  ) {}

  async enter(hotelId: string, session: AnySession) {
    const [hotel] = await this.root
      .select({ name: hotels.name })
      .from(hotels)
      .where(eq(hotels.id, hotelId));
    if (!hotel) throw new NotFoundException(apiError("notFound", "Ese hotel no existe"));
    // Si ya estaba dentro de otro, sale de aquel antes de entrar en este.
    if (session.support) await this.exit(session);
    await this.root.transaction(async (tx) => {
      await tx
        .update(sessions)
        .set({ supportHotelId: hotelId })
        .where(eq(sessions.id, session.sessionId));
      await tx
        .insert(supportAccesses)
        .values({ hotelId, userId: session.user.id, actorName: session.user.name });
      await this.events.record(session, "support_started", hotel.name, null, tx);
    });
  }

  async exit(session: AnySession) {
    if (!session.support || !session.hotel) {
      throw new ConflictException(apiError("notInSupport", "No estás en modo soporte"));
    }
    const hotel = session.hotel;
    await this.root.transaction(async (tx) => {
      await tx
        .update(sessions)
        .set({ supportHotelId: null })
        .where(eq(sessions.id, session.sessionId));
      await this.close(tx, hotel.id, session.user.id);
      await this.events.record(session, "support_ended", hotel.name, null, tx);
    });
  }

  /** Un cambio hecho dentro: al registro, con el hotel y qué se tocó, y suma uno al acceso. */
  async recordChange(session: AnySession, method: string, path: string) {
    if (!session.hotel) return;
    const hotelId = session.hotel.id;
    await this.events.record(
      session,
      "support_change",
      session.hotel.name,
      describeChange(method, path),
    );
    await this.root
      .update(supportAccesses)
      .set({ changes: sql`${supportAccesses.changes} + 1` })
      .where(this.open(hotelId, session.user.id));
  }

  /** Para el hotel (RLS): sus accesos de soporte, lo último primero. */
  async list(): Promise<SupportAccess[]> {
    const rows = await this.db
      .select()
      .from(supportAccesses)
      .orderBy(desc(supportAccesses.startedAt))
      .limit(100);
    return rows.map((row) => ({
      id: row.id,
      actorName: row.actorName,
      startedAt: row.startedAt.toISOString(),
      endedAt: row.endedAt?.toISOString() ?? null,
      changes: row.changes,
    }));
  }

  private open(hotelId: string, userId: string) {
    return and(
      eq(supportAccesses.hotelId, hotelId),
      eq(supportAccesses.userId, userId),
      isNull(supportAccesses.endedAt),
    );
  }

  private async close(db: Pick<Database, "update">, hotelId: string, userId: string) {
    await db.update(supportAccesses).set({ endedAt: new Date() }).where(this.open(hotelId, userId));
  }
}
