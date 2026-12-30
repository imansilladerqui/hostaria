import type { PlatformSettings } from "@hostaria/shared";
import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { and, eq, gte, sql } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { type Transaction, withHotel } from "../db/hotelScope.js";
import { type AI_USAGE_KINDS, aiUsage, hotels } from "../db/schema.js";
import { PlatformSettingsService } from "../platform/platformSettings.service.js";
import { metered } from "./aiMeter.js";

type AiUsageKind = (typeof AI_USAGE_KINDS)[number];
/** Quién usa la IA y para qué. `userId` null: no cuenta para nadie (importar, al dar de alta). */
export type AiUse = { hotelId: string; userId: string | null; kind: AiUsageKind };

/**
 * Lo que se aparta al empezar (2 céntimos de dólar) hasta saber el coste real: varias preguntas a
 * la vez no pueden colarse todas con el mismo saldo. Si el servidor se cae a medias, queda como
 * gasto: el error va a favor del límite.
 */
const RESERVED_MICROS = 20_000;
const MICROS_PER_CENT = 10_000;

/** El primer instante del mes o del día de hoy, en la hora del hotel. */
const startOf = (unit: "month" | "day") =>
  sql`(date_trunc(${sql.raw(`'${unit}'`)}, now() at time zone ${hotels.timezone}) at time zone ${hotels.timezone})`;

/** El gasto del mes de un hotel, en millonésimas de dólar. Dentro de `withHotel`. */
export const monthSpend = async (tx: Transaction, hotelId: string) => {
  const [row] = await tx
    .select({ micros: sql<number>`coalesce(sum(${aiUsage.costMicros}), 0)::float8` })
    .from(aiUsage)
    .innerJoin(hotels, eq(hotels.id, aiUsage.hotelId))
    .where(and(eq(aiUsage.hotelId, hotelId), gte(aiUsage.createdAt, startOf("month"))));
  return row?.micros ?? 0;
};

type Spent = { micros: number; questions: number; reviews: number };

/**
 * El cortafuegos de gasto de la IA incluida: la paga hostar.ia, así que cada hotel tiene un
 * máximo de dinero al mes y de revisiones al día, y cada persona, de preguntas al día. Los
 * límites se cambian en la consola.
 */
@Injectable()
export class AiUsageService {
  constructor(
    @Inject(DB_ROOT) private readonly root: Database,
    private readonly settings: PlatformSettingsService,
  ) {}

  private async spent(tx: Transaction, use: AiUse): Promise<Spent> {
    const today = and(eq(aiUsage.hotelId, use.hotelId), gte(aiUsage.createdAt, startOf("day")));
    const [row] = await tx
      .select({
        questions: sql<number>`(count(*) filter (where ${aiUsage.kind} in ('chat', 'draft') and ${aiUsage.userId} = ${use.userId}))::int`,
        reviews: sql<number>`(count(*) filter (where ${aiUsage.kind} = 'review'))::int`,
      })
      .from(aiUsage)
      .innerJoin(hotels, eq(hotels.id, aiUsage.hotelId))
      .where(today);
    return {
      micros: await monthSpend(tx, use.hotelId),
      questions: row?.questions ?? 0,
      reviews: row?.reviews ?? 0,
    };
  }

  private refuse(use: AiUse, spent: Spent, limits: PlatformSettings) {
    const stop = (code: string, message: string, extra: Record<string, unknown> = {}) => {
      throw new HttpException(apiError(code, message, extra), HttpStatus.TOO_MANY_REQUESTS);
    };
    if (spent.micros >= limits.aiMonthlyCents * MICROS_PER_CENT) {
      stop(
        "aiMonthlyLimit",
        "El hotel ha llegado al uso de la IA incluido este mes. Vuelve el día 1; el resto del programa funciona igual",
      );
    }
    if (use.kind === "review" && spent.reviews >= limits.aiDailyReviews) {
      stop("aiReviewLimit", "Hoy ya no quedan revisiones del hotel. Mañana puedes pedir otra", {
        max: limits.aiDailyReviews,
      });
    }
    if (
      (use.kind === "chat" || use.kind === "draft") &&
      spent.questions >= limits.aiDailyQuestions
    ) {
      stop("aiDailyLimit", "Ya has usado tus preguntas a la IA de hoy. Mañana puedes seguir", {
        max: limits.aiDailyQuestions,
      });
    }
  }

  /** Lanza 429 si ya no se puede. No aparta nada: es para avisar antes de empezar. */
  async check(use: AiUse) {
    const limits = await this.settings.get();
    const spent = await withHotel(this.root, use.hotelId, (tx) => this.spent(tx, use));
    this.refuse(use, spent, limits);
  }

  /**
   * ¿Puede el hotel revisarse solo? Las revisiones automáticas dejan siempre una libre al día para
   * quien pulse «Revisar ahora» (salvo que el límite sea una).
   */
  async allowsAutoReview(hotelId: string) {
    const limits = await this.settings.get();
    const use: AiUse = { hotelId, userId: null, kind: "review" };
    const spent = await withHotel(this.root, hotelId, (tx) => this.spent(tx, use));
    return (
      spent.micros < limits.aiMonthlyCents * MICROS_PER_CENT &&
      spent.reviews < Math.max(1, limits.aiDailyReviews - 1)
    );
  }

  /**
   * Hace la tarea si cabe en los límites y apunta lo que costó. En transacciones propias: el gasto
   * queda apuntado aunque la petición falle después y se deshaga.
   */
  async run<T>(use: AiUse, task: () => Promise<T>): Promise<T> {
    const limits = await this.settings.get();
    const id = await withHotel(this.root, use.hotelId, async (tx) => {
      // De una en una por hotel: contar y apuntar tiene que ser un solo paso.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`ai_usage:${use.hotelId}`}, 0))`,
      );
      this.refuse(use, await this.spent(tx, use), limits);
      const [row] = await tx
        .insert(aiUsage)
        .values({ ...use, costMicros: RESERVED_MICROS })
        .returning({ id: aiUsage.id });
      if (!row) throw new Error("INSERT sin fila devuelta");
      return row.id;
    });
    const tally = { micros: 0 };
    let done = false;
    try {
      const result = await metered(tally, task);
      done = true;
      return result;
    } finally {
      await withHotel(this.root, use.hotelId, async (tx) => {
        const own = and(eq(aiUsage.id, id), eq(aiUsage.hotelId, use.hotelId));
        // Si falló sin gastar nada, no le cuenta a nadie.
        if (!done && tally.micros === 0) await tx.delete(aiUsage).where(own);
        else await tx.update(aiUsage).set({ costMicros: tally.micros }).where(own);
      });
    }
  }
}
