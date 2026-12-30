import type {
  AccessRequest,
  AccessRequestInput,
  DismissRequestInput,
  InvitationLink,
  JobTitle,
} from "@hostaria/shared";
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { desc, eq } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { WindowCounter } from "../common/windowCounter.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { accessRequests } from "../db/schema.js";
import { InvitationMailer } from "../onboarding/invitationMail.js";
import { HUMAN_CHECK, type HumanCheck } from "./humanCheck.js";
import { PlatformService } from "./platform.service.js";

/** Solicitudes por IP y hora: de sobra para una persona, poco para un bot que llena la tabla. */
const REQUESTS_PER_IP_PER_HOUR = 5;
const HOUR_MS = 60 * 60 * 1000;

/**
 * «Pide tu alta», de la landing a la consola. El formulario es público (sin sesión), así que
 * se defiende solo: un campo trampa para bots, la prueba de Turnstile, un tope por IP y una
 * solicitud pendiente por email. Invitar sigue siendo cosa de una persona del equipo: una solicitud no crea nada.
 */
@Injectable()
export class AccessRequestsService {
  /** Cuántas solicitudes por IP en la última hora (la misma pieza que el freno del login). */
  private readonly perIp = new WindowCounter(HOUR_MS);

  constructor(
    @Inject(DB_ROOT) private readonly root: Database,
    private readonly platform: PlatformService,
    @Inject(HUMAN_CHECK) private readonly human: HumanCheck,
    private readonly mailer: InvitationMailer,
  ) {}

  /** Devuelve siempre lo mismo: así nadie averigua si un email ya pidió el alta. */
  async submit(input: AccessRequestInput, ip: string, now = Date.now()): Promise<void> {
    this.assertAllowed(ip);
    // Un bot rellena el campo oculto: le decimos que sí y no guardamos nada.
    if (input.nickname) return;
    if (!(await this.human.verify(input.captcha, ip))) {
      throw new BadRequestException(
        apiError("humanCheckFailed", "No hemos podido comprobar que eres una persona"),
      );
    }
    await this.root
      .insert(accessRequests)
      .values({
        name: input.name,
        hotelName: input.hotelName,
        email: input.email,
        rooms: input.rooms,
        town: input.town,
        website: input.website || null,
        locale: input.locale,
        consentAt: new Date(now),
      })
      // Ya hay una pendiente con ese email: no se duplica.
      .onConflictDoNothing();
  }

  async list(): Promise<AccessRequest[]> {
    const rows = await this.root
      .select()
      .from(accessRequests)
      .orderBy(desc(accessRequests.createdAt))
      .limit(200);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      hotelName: row.hotelName,
      email: row.email,
      rooms: row.rooms,
      town: row.town,
      website: row.website,
      locale: row.locale === "en" ? "en" : "es",
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      decidedAt: row.decidedAt?.toISOString() ?? null,
      dismissReason: row.dismissReason,
      notified: row.notifiedAt !== null,
    }));
  }

  /** Invitar desde la solicitud: el enlace lleva su email y el nombre del hotel. */
  async invite(id: string, jobTitle: JobTitle, adminId: string): Promise<InvitationLink> {
    const request = await this.pending(id);
    const link = await this.platform.invite(
      {
        email: request.email,
        jobTitle,
        hotelName: request.hotelName,
        note: `Solicitud de la web · ${request.name} · ${request.town} · ${request.rooms} hab.`,
      },
      adminId,
    );
    await this.root
      .update(accessRequests)
      .set({ status: "invited", invitationId: link.id, decidedBy: adminId, decidedAt: new Date() })
      .where(eq(accessRequests.id, id));
    return link;
  }

  /**
   * Descartar, y si se pide, avisar por correo. El correo va antes de guardar: si el proveedor
   * falla, la solicitud sigue pendiente y se puede reintentar (nadie queda «descartado sin aviso»).
   */
  async dismiss(id: string, adminId: string, input: DismissRequestInput): Promise<void> {
    const request = await this.pending(id);
    const now = new Date();
    if (input.notify) {
      await this.mailer.decline({
        to: request.email,
        name: request.name,
        hotelName: request.hotelName,
        reason: input.reason,
        locale: request.locale === "en" ? "en" : "es",
      });
    }
    await this.root
      .update(accessRequests)
      .set({
        status: "dismissed",
        decidedBy: adminId,
        decidedAt: now,
        dismissReason: input.reason || null,
        notifiedAt: input.notify ? now : null,
      })
      .where(eq(accessRequests.id, id));
  }

  private async pending(id: string) {
    const [request] = await this.root
      .select()
      .from(accessRequests)
      .where(eq(accessRequests.id, id))
      .limit(1);
    if (!request) throw new NotFoundException(apiError("notFound", "Esa solicitud no existe"));
    if (request.status !== "pending") {
      throw new ConflictException(apiError("alreadyDecided", "Esa solicitud ya está resuelta"));
    }
    return request;
  }

  private assertAllowed(ip: string) {
    if (this.perIp.increment(ip) > REQUESTS_PER_IP_PER_HOUR) {
      throw new HttpException(
        apiError("tooManyAttempts", "Demasiadas solicitudes. Vuelve a probar dentro de una hora."),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
