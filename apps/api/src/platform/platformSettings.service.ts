import { AI_LIMITS, type PlatformSettings } from "@hostaria/shared";
import { Global, Inject, Injectable, Module } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { type Database, DB_ROOT } from "../db/client.js";
import { platformSettings } from "../db/schema.js";

/**
 * Los ajustes de la plataforma (una fila). Con la conexión propietaria: el rol de la app no
 * puede leer la tabla. Lo usan el alta (plazo de los enlaces, texto del correo), el /auth/me
 * (el aviso) y la consola, que es la única que los cambia.
 */
@Injectable()
export class PlatformSettingsService {
  constructor(@Inject(DB_ROOT) private readonly root: Database) {}

  async get(): Promise<PlatformSettings> {
    const [row] = await this.root
      .select({
        invitationTtlDays: platformSettings.invitationTtlDays,
        mailFromName: platformSettings.mailFromName,
        inviteMessage: platformSettings.inviteMessage,
        announcement: platformSettings.announcement,
        aiMonthlyCents: platformSettings.aiMonthlyCents,
        aiDailyQuestions: platformSettings.aiDailyQuestions,
        aiDailyReviews: platformSettings.aiDailyReviews,
      })
      .from(platformSettings)
      .where(eq(platformSettings.id, 1))
      .limit(1);
    // La migración crea la fila; si alguien la borró, valen los de partida.
    return (
      row ?? {
        invitationTtlDays: 7,
        mailFromName: "hostar.ia",
        inviteMessage: "",
        announcement: "",
        aiMonthlyCents: AI_LIMITS.monthlyCents,
        aiDailyQuestions: AI_LIMITS.dailyQuestions,
        aiDailyReviews: AI_LIMITS.dailyReviews,
      }
    );
  }

  async update(input: PlatformSettings, userId: string): Promise<PlatformSettings> {
    await this.root
      .insert(platformSettings)
      .values({ id: 1, ...input, updatedBy: userId })
      .onConflictDoUpdate({
        target: platformSettings.id,
        set: { ...input, updatedBy: userId, updatedAt: sql`now()` },
      });
    return this.get();
  }
}

@Global()
@Module({ providers: [PlatformSettingsService], exports: [PlatformSettingsService] })
export class PlatformSettingsModule {}
