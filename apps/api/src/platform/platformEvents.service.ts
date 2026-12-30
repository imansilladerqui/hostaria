import type { PlatformAction, PlatformEvent } from "@hostaria/shared";
import { Inject, Injectable } from "@nestjs/common";
import { desc, eq } from "drizzle-orm";
import type { SessionContext } from "../auth/sessionContext.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { accessRequests, hotelInvitations, platformEvents } from "../db/schema.js";

type Actor = Pick<SessionContext, "user">;

/**
 * El registro de la consola: quién hizo qué y sobre qué. Solo añade filas; nada lo edita ni lo
 * borra. Con la conexión propietaria, porque el rol de la app no puede ni leer la tabla.
 */
@Injectable()
export class PlatformEventsService {
  constructor(@Inject(DB_ROOT) private readonly root: Database) {}

  async record(
    actor: Actor,
    action: PlatformAction,
    target: string,
    detail: string | null = null,
    db: Pick<Database, "insert"> = this.root,
  ) {
    await db.insert(platformEvents).values({
      action,
      actorId: actor.user.id,
      actorName: actor.user.name,
      actorEmail: actor.user.email,
      target,
      detail,
    });
  }

  async list(): Promise<PlatformEvent[]> {
    const rows = await this.root
      .select()
      .from(platformEvents)
      .orderBy(desc(platformEvents.createdAt))
      .limit(500);
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      actorName: row.actorName,
      actorEmail: row.actorEmail,
      target: row.target,
      detail: row.detail,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /** «ana@hotelmar.es · Hotel Mar»: cómo se nombra un enlace en el registro. */
  async invitationTarget(id: string): Promise<string> {
    const [row] = await this.root
      .select({ email: hotelInvitations.email, hotelName: hotelInvitations.hotelName })
      .from(hotelInvitations)
      .where(eq(hotelInvitations.id, id))
      .limit(1);
    return row ? [row.email, row.hotelName].filter(Boolean).join(" · ") : id;
  }

  async requestTarget(id: string): Promise<string> {
    const [row] = await this.root
      .select({ email: accessRequests.email, hotelName: accessRequests.hotelName })
      .from(accessRequests)
      .where(eq(accessRequests.id, id))
      .limit(1);
    return row ? `${row.email} · ${row.hotelName}` : id;
  }
}
