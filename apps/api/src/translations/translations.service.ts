import {
  type TranslationLocale,
  type TranslationProblem,
  type TranslationRow,
  translationProblem,
} from "@hostaria/shared";
import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import type { SessionContext } from "../auth/sessionContext.js";
import { apiError } from "../common/apiError.js";
import { type Database, DB_ROOT } from "../db/client.js";
import { translations, users } from "../db/schema.js";
import { PlatformEventsService } from "../platform/platformEvents.service.js";

const PROBLEM_MESSAGES: Record<TranslationProblem, string> = {
  empty: "El texto no puede quedar vacío",
  placeholders: "El texto tiene que llevar las mismas variables entre llaves que antes",
  bold: "Hay un ** sin cerrar",
};

const problemError = (key: string, locale: string, problem: TranslationProblem) =>
  new BadRequestException(
    apiError(`translation_${problem}`, `${key} (${locale}): ${PROBLEM_MESSAGES[problem]}`, {
      key,
      locale,
    }),
  );

/** Para el registro: un texto largo no llena la fila. */
const short = (text: string) => (text.length > 120 ? `${text.slice(0, 117)}…` : text);

/**
 * Los textos de la web y del panel. Se leen sin sesión (la landing los necesita) y solo el
 * equipo de la plataforma los cambia. Cada cambio queda en el registro de la consola, con el
 * texto de antes: así se puede volver atrás.
 */
@Injectable()
export class TranslationsService {
  constructor(
    @Inject(DB_ROOT) private readonly root: Database,
    private readonly events: PlatformEventsService,
  ) {}

  async messages(locale: TranslationLocale): Promise<Record<string, string>> {
    const rows = await this.root
      .select({ key: translations.key, text: translations.text })
      .from(translations)
      .where(eq(translations.locale, locale));
    return Object.fromEntries(rows.map((row) => [row.key, row.text]));
  }

  async list(): Promise<TranslationRow[]> {
    const rows = await this.root
      .select({
        key: translations.key,
        locale: translations.locale,
        text: translations.text,
        updatedAt: translations.updatedAt,
        updatedBy: users.name,
      })
      .from(translations)
      .leftJoin(users, eq(users.id, translations.updatedBy))
      .orderBy(translations.key);
    const byKey = new Map<string, TranslationRow>();
    for (const row of rows) {
      const entry = byKey.get(row.key) ?? {
        key: row.key,
        es: "",
        en: "",
        updatedAt: null,
        updatedBy: null,
      };
      entry[row.locale as TranslationLocale] = row.text;
      // La fecha de la fila es la del último cambio en cualquiera de los dos idiomas.
      if (row.updatedAt && (!entry.updatedAt || row.updatedAt.toISOString() > entry.updatedAt)) {
        entry.updatedAt = row.updatedAt.toISOString();
        entry.updatedBy = row.updatedBy;
      }
      byKey.set(row.key, entry);
    }
    return [...byKey.values()];
  }

  async update(
    session: SessionContext,
    input: { key: string; locale: TranslationLocale; text: string },
  ): Promise<TranslationRow> {
    const before = await this.current(input.key, input.locale);
    if (before === null)
      throw new NotFoundException(apiError("translationNotFound", "Esa clave no existe"));
    if (before !== input.text) {
      const problem = translationProblem(input.text, before);
      if (problem) throw problemError(input.key, input.locale, problem);
      await this.write(input.key, input.locale, input.text, session.user.id);
      await this.events.record(
        session,
        "translation_updated",
        `${input.key} (${input.locale})`,
        `«${short(before)}» → «${short(input.text)}»`,
      );
    }
    const row = (await this.list()).find((entry) => entry.key === input.key);
    if (!row) throw new NotFoundException(apiError("translationNotFound", "Esa clave no existe"));
    return row;
  }

  private async current(key: string, locale: TranslationLocale) {
    const [row] = await this.root
      .select({ text: translations.text })
      .from(translations)
      .where(and(eq(translations.key, key), eq(translations.locale, locale)))
      .limit(1);
    return row?.text ?? null;
  }

  private async write(key: string, locale: TranslationLocale, text: string, userId: string) {
    await this.root
      .update(translations)
      .set({ text, updatedBy: userId, updatedAt: sql`now()` })
      .where(and(eq(translations.key, key), eq(translations.locale, locale)));
  }
}
