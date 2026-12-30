import { randomUUID } from "node:crypto";
import {
  AI_CHAT_HISTORY,
  AI_PROPOSAL_TTL_MINUTES,
  AI_REVIEW_MIN_MINUTES,
  AI_REVIEW_TTL_HOURS,
  type AiAction,
  type AiChatMessage,
  type AiReviewState,
  addDays,
  aiToolDefinitions,
  type DraftRequest,
  type IsoDate,
  type MessageDraft,
  messageDraftSchema,
  parseToolCall,
  type Role,
  stayNights,
  todayIn,
} from "@hostaria/shared";
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { reasonOf } from "../common/databaseError.filter.js";
import { type Database, DB, DB_ROOT } from "../db/client.js";
import { outsideRequest, withHotel } from "../db/hotelScope.js";
import {
  aiActions,
  aiMessages,
  aiReviews,
  hotels,
  ratePlans,
  reservations,
  rooms as roomsTable,
  roomTypes,
  users,
} from "../db/schema.js";
import { DailyRatesService } from "../rates/dailyRates.service.js";
import { ReservationsService } from "../reservations/reservations.service.js";
import {
  answerKey,
  isFreshStart,
  isWatched,
  saveAnswer,
  savedAnswer,
  standsAlone,
} from "./aiAnswerCache.js";
import { findOperation, operationAreas, operations } from "./aiCatalog.js";
import { type AiContext, type HotelFacts } from "./aiClient.js";
import { AiGateway } from "./aiGateway.js";
import { answerOwn, offTopicReply, understandOwn } from "./aiOwnAnswers.js";
import { PersonalData } from "./aiPrivacy.js";
import {
  euros,
  isGrave,
  isOperation,
  ProposalProblem,
  parseOperationCall,
  type ResolvedCall,
  type ResolvedOperation,
  type ResolvedShortcut,
  resolveCall,
  resolveOperation,
  TOOL_ROLES,
  unwrapShortcut,
} from "./aiTools.js";
import { AiUsageService } from "./aiUsage.service.js";
import { ApiCaller } from "./apiCaller.js";
import { hotelFingerprint, hotelSnapshot } from "./hotelSnapshot.js";

/** «2026-12-22» → «22 de diciembre» o «22 December»: como se escribe en un mensaje. */
const longDate = (iso: string, language: "es" | "en") =>
  new Intl.DateTimeFormat(language === "en" ? "en-GB" : "es-ES", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));

/** Quién pide o confirma. `cookie`: su sesión, para que las operaciones vayan como suyas. */
type Actor = { userId: string; role: Role; cookie?: string };
type ActionRow = typeof aiActions.$inferSelect;

/**
 * La IA del hotel. Todo pasa por aquí: preguntar al modelo y convertir lo que dice el modelo en algo que una persona confirma.
 */

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    /** Para lo que sigue tras contestar (la revisión): cada tramo, en `withHotel`. */
    @Inject(DB_ROOT) private readonly root: Database,
    private readonly reservations: ReservationsService,
    private readonly rates: DailyRatesService,
    private readonly api: ApiCaller,
    private readonly gateway: AiGateway,
    private readonly usage: AiUsageService,
  ) {}

  private async context(hotelId: string): Promise<AiContext & { timezone: string }> {
    const [hotel] = await this.db
      .select({ name: hotels.name, timezone: hotels.timezone })
      .from(hotels)
      .where(eq(hotels.id, hotelId));
    const types = await this.db
      .select({ code: roomTypes.code, name: roomTypes.name })
      .from(roomTypes)
      .where(eq(roomTypes.active, true))
      .orderBy(asc(roomTypes.sortOrder));
    const plans = await this.db
      .select({ code: ratePlans.code, name: ratePlans.name })
      .from(ratePlans)
      .where(eq(ratePlans.active, true))
      .orderBy(asc(ratePlans.createdAt));
    const timezone = hotel?.timezone ?? "Europe/Madrid";
    return {
      today: todayIn(timezone),
      timezone,
      hotelName: hotel?.name ?? "",
      roomTypes: types,
      ratePlans: plans,
    };
  }

  // ─── Proponer y confirmar ──────────────────────────────────────────────────

  /**
   * Lo que propuso el modelo, validado y traducido a filas del hotel; o el problema, explicado.
   * Sin guardar nada: lo usan las propuestas (que luego se guardan) y la evaluación en español.
   */
  async resolveProposal(
    hotelId: string,
    actor: Actor,
    result: { reply: string; calls: { tool: string; input: unknown }[] },
  ): Promise<{ resolved: ResolvedCall[]; problem: string | null }> {
    // Lo que no pasa el esquema se descarta: el modelo no puede inventarse herramientas.
    const calls = result.calls.map(unwrapShortcut);
    const shortcuts = calls.map(parseToolCall).filter((call) => call !== null);
    const operationCalls = calls.map(parseOperationCall).filter((call) => call !== null);
    let resolved: ResolvedCall[] = [];
    let problem: string | null = shortcuts.length + operationCalls.length ? null : result.reply;
    try {
      const all = [
        ...(await Promise.all(shortcuts.map((call) => resolveCall(this.db, call)))),
        ...(await Promise.all(
          operationCalls.map((call) => resolveOperation(this.db, hotelId, call)),
        )),
      ];
      // El modelo a veces repite la misma propuesta (una con «STD», otra con el id): ya
      // resueltas son iguales, y se proponen una sola vez.
      const seen = new Set<string>();
      resolved = all.filter((call) => {
        const key = isOperation(call)
          ? JSON.stringify([call.operation, call.params, call.query, call.body])
          : JSON.stringify([call.tool, call.ids, call.input]);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      // Las operaciones las vuelve a comprobar su ruta al ejecutarse, con el rol de quien confirma.
      const forbidden = resolved.find(
        (call) => !isOperation(call) && !TOOL_ROLES[call.tool].includes(actor.role),
      );
      if (forbidden) problem = "Cambiar precios es cosa de dirección.";
    } catch (error) {
      if (!(error instanceof ProposalProblem)) throw error;
      problem = error.message;
    }

    return { resolved, problem };
  }

  /**
   * Una pregunta de la evaluación: el modelo real, sus consultas por las
   * rutas de siempre, y lo que propondría ya resuelto. No guarda propuesta ni mensaje.
   */
  async trial(hotelId: string, actor: Actor, text: string) {
    const context = await this.context(hotelId);
    const facts = await this.facts(context.today);
    const { result } = await this.askChat(hotelId, actor, { text, history: [], context, facts });
    return { reply: result.reply, ...(await this.resolveProposal(hotelId, actor, result)) };
  }

  // ─── Los datos personales no salen ─────────────────────────────────────────

  /** Los huéspedes del hotel que salen con nombre y apellido en estos textos, para taparlos. */
  private async privacyFor(texts: string[]): Promise<PersonalData> {
    const all = texts.join("\n");
    const { rows } = await this.db.execute<{ name: string }>(sql`
      select name from (
        select guest_name as name from reservations
        union select concat_ws(' ', first_name, last_name1, last_name2) from guests
        union select concat_ws(' ', first_name, last_name1) from guests
      ) known
      where name like '% %' and position(lower(name) in lower(${all})) > 0`);
    return new PersonalData(rows.map((row) => row.name));
  }

  /**
   * La pregunta al modelo, con los datos personales tapados a la ida (texto, historial y lo que
   * consulta) y puestos otra vez a la vuelta. `repeatable`: solo leyó datos cuya huella vigilamos.
   */
  private async askChat(
    hotelId: string,
    actor: Actor,
    input: {
      text: string;
      history: { role: "user" | "assistant"; text: string }[];
      context: AiContext;
      facts: HotelFacts;
    },
  ) {
    const privacy = await this.privacyFor([input.text, ...input.history.map((turn) => turn.text)]);
    let repeatable = true;
    const answer = await this.gateway.withAi(
      { hotelId, userId: actor.userId, kind: "chat" },
      (client) =>
        client.chat({
          text: privacy.hideText(input.text),
          history: input.history.map((turn) => ({ ...turn, text: privacy.hideText(turn.text) })),
          context: { ...input.context, facts: input.facts },
          tools: aiToolDefinitions(),
          runTool: async (tool, raw) => {
            if (tool === "read") {
              const id = (raw as { operation?: unknown } | null)?.operation;
              const operation = typeof id === "string" ? findOperation(id) : null;
              if (!operation || !isWatched(operation.area)) repeatable = false;
            }
            return privacy.hide(await this.runTool(actor, tool, privacy.show(raw)));
          },
        }),
    );
    return { result: privacy.show(answer), repeatable };
  }

  /** Valida lo que propuso el modelo y lo guarda en `ai_actions`, propuesto o ya fallido. */
  private async recordProposal(
    hotelId: string,
    actor: Actor,
    text: string,
    result: { reply: string; calls: { tool: string; input: unknown }[] },
  ) {
    const { resolved, problem } = await this.resolveProposal(hotelId, actor, result);
    const now = new Date();
    const [row] = await this.db
      .insert(aiActions)
      .values({
        hotelId,
        createdBy: actor.userId,
        prompt: text,
        reply: problem ? "No puedo proponerlo así." : result.reply,
        // Una propuesta imposible queda apuntada igual, ya cerrada: también es un registro.
        status: problem ? "failed" : "proposed",
        calls: resolved,
        error: problem,
        decidedBy: problem ? actor.userId : null,
        decidedAt: problem ? now : null,
        expiresAt: new Date(now.getTime() + AI_PROPOSAL_TTL_MINUTES * 60_000),
      })
      .returning();
    if (!row) throw new Error("INSERT sin fila devuelta");
    return row;
  }

  // ─── El chat ───────────────────────────────────────────────────────────────

  /**
   * Una pregunta en el chat, de lo más barato a lo más caro: lo que no es del hotel se rechaza, lo
   * de cada día se contesta con la base, lo ya contestado sin que nada cambie se repite, y solo
   * entonces se pregunta a la IA. Nada de lo anterior gasta ni cuenta en los límites.
   *
   * La IA no recuerda nada: en cada pregunta se le manda el contexto del hotel, sus cifras de hoy
   * y los últimos mensajes de esta persona. Si pide un cambio, la propuesta va a `ai_actions` y se
   * confirma desde el propio mensaje.
   */
  async chat(hotelId: string, actor: Actor, text: string): Promise<AiChatMessage[]> {
    const refusal = offTopicReply(text);
    if (refusal) return this.record(hotelId, actor, text, refusal);

    const context = await this.context(hotelId);
    const facts = await this.facts(context.today);
    const own = understandOwn(text);
    if (own) {
      const reply = await answerOwn(this.db, own, context.today, facts);
      return this.record(hotelId, actor, text, reply);
    }

    const rows = await this.threadRows(actor.userId);
    // Tras una pausa, una pregunta completa no arrastra lo de antes: así se puede reutilizar.
    const alone = standsAlone(text) && isFreshStart(rows.at(-1)?.createdAt);
    const key = alone ? await answerKey(this.db, actor.role, context.today, text) : null;
    const saved = key ? await savedAnswer(this.db, hotelId, key) : null;
    if (saved) return this.record(hotelId, actor, text, saved);

    const history = alone
      ? []
      : rows.slice(-AI_CHAT_HISTORY).map((message) => ({ role: message.role, text: message.text }));
    const { result, repeatable } = await this.askChat(hotelId, actor, {
      text,
      history,
      context,
      facts,
    });
    const proposal = result.calls.length
      ? await this.recordProposal(hotelId, actor, text, result)
      : null;
    if (key && repeatable && !proposal) await saveAnswer(this.db, hotelId, key, result.reply);
    const reply = proposal?.error
      ? `No puedo proponerlo así: ${proposal.error}`
      : (proposal?.reply ?? result.reply);
    return this.record(hotelId, actor, text, reply, proposal?.id);
  }

  /** Guarda la pregunta y su respuesta en la conversación de esta persona. */
  private async record(
    hotelId: string,
    actor: Actor,
    text: string,
    reply: string,
    actionId: string | null = null,
  ): Promise<AiChatMessage[]> {
    const now = Date.now();
    const rows = await this.db
      .insert(aiMessages)
      .values([
        { hotelId, userId: actor.userId, role: "user", text, createdAt: new Date(now) },
        {
          hotelId,
          userId: actor.userId,
          role: "assistant",
          text: reply,
          actionId,
          // Un milisegundo después: la respuesta siempre va detrás de la pregunta.
          createdAt: new Date(now + 1),
        },
      ])
      .returning();
    return this.toMessages(rows);
  }

  /** La conversación de esta persona, de la más antigua a la última (las 100 últimas). */
  async thread(userId: string): Promise<AiChatMessage[]> {
    return this.toMessages(await this.threadRows(userId));
  }

  /** «Empezar de cero»: borra la conversación. Las propuestas siguen en el registro. */
  async clearThread(userId: string) {
    await this.db.delete(aiMessages).where(eq(aiMessages.userId, userId));
  }

  private async threadRows(userId: string) {
    const rows = await this.db
      .select()
      .from(aiMessages)
      .where(eq(aiMessages.userId, userId))
      .orderBy(desc(aiMessages.createdAt))
      .limit(100);
    return rows.reverse();
  }

  private async toMessages(rows: (typeof aiMessages.$inferSelect)[]): Promise<AiChatMessage[]> {
    const ids = rows.map((row) => row.actionId).filter((id) => id !== null);
    const actions = new Map(
      ids.length
        ? (
            await this.toActions(
              await this.db.select().from(aiActions).where(inArray(aiActions.id, ids)),
            )
          ).map((action) => [action.id, action])
        : [],
    );
    return rows.map((row) => ({
      id: row.id,
      role: row.role,
      text: row.text,
      action: row.actionId ? (actions.get(row.actionId) ?? null) : null,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /** Las cifras de hoy: ocupación, llegadas, salidas y reservas sin habitación. */
  private async facts(today: IsoDate): Promise<HotelFacts> {
    const live = inArray(reservations.status, ["confirmed", "checked_in"]);
    const count = async (where: SQL | undefined) =>
      (
        await this.db.select({ value: sql<number>`count(*)::int` }).from(reservations).where(where)
      )[0]?.value ?? 0;
    const [rooms] = await this.db
      .select({ value: sql<number>`count(*)::int` })
      .from(roomsTable)
      .where(eq(roomsTable.active, true));
    return {
      roomsTotal: rooms?.value ?? 0,
      occupiedTonight: await count(
        and(live, lte(reservations.checkIn, today), gt(reservations.checkOut, today)),
      ),
      arrivalsToday: await count(
        and(eq(reservations.status, "confirmed"), eq(reservations.checkIn, today)),
      ),
      departuresToday: await count(and(live, eq(reservations.checkOut, today))),
      unassignedSoon: await count(
        and(
          eq(reservations.status, "confirmed"),
          isNull(reservations.roomId),
          gte(reservations.checkIn, today),
          lte(reservations.checkIn, addDays(today, 7)),
        ),
      ),
    };
  }

  /**
   * Ejecuta todo lo propuesto, en un SAVEPOINT: o se aplica todo o nada. Si algo falla (la
   * habitación se ocupó mientras tanto), el savepoint se deshace y la propuesta queda «fallida»
   * con el motivo; la petición termina bien para que ese registro se guarde.
   */
  async confirm(
    hotelId: string,
    actor: Actor,
    id: string,
    secrets: Record<string, string> = {},
  ): Promise<AiAction> {
    const row = await this.lockProposal(id);
    if (row.expiresAt < new Date()) {
      return this.close(row.id, { status: "expired" });
    }
    const calls = row.calls as ResolvedCall[];
    const shortcuts = calls.filter((call): call is ResolvedShortcut => !isOperation(call));
    const operationCalls = calls.filter(isOperation);
    // Se comprueba quién confirma, no quién pidió: la IA no da permisos.
    if (shortcuts.some((call) => !TOOL_ROLES[call.tool].includes(actor.role))) {
      throw new ForbiddenException(
        apiError("forbidden", "Tu rol no puede confirmar alguna de estas acciones"),
      );
    }
    const missing = operationCalls.flatMap((call) => call.secrets).filter((name) => !secrets[name]);
    if (missing.length) {
      throw new UnprocessableEntityException(
        apiError("aiSecretsMissing", `Escribe ${missing.join(", ")} para confirmar`),
      );
    }
    try {
      await this.db.transaction(async () => {
        for (const call of shortcuts) await this.execute(hotelId, call);
      });
    } catch (error) {
      this.logger.warn(`Propuesta ${row.id} sin aplicar: ${(error as Error).message}`);
      return this.close(row.id, { status: "failed", error: reasonOf(error), actor });
    }
    // Cada operación va por su ruta, como si la persona pulsara el botón: su rol, su hotel, sus
    // validaciones. Si una falla, se para ahí y se dice por qué. Lo anterior ya quedó hecho (cada
    // ruta confirma lo suyo), así que el error dice qué se aplicó y qué no.
    const applied = shortcuts.map((call) => call.summary);
    for (const [index, call] of operationCalls.entries()) {
      const failure = await this.runOperation(actor, call, secrets);
      if (failure) {
        const pending = operationCalls.slice(index + 1).map((next) => next.summary);
        const error = [
          `No se pudo: ${call.summary}. ${failure}`,
          applied.length ? `Sí quedó hecho: ${applied.join("; ")}.` : "",
          pending.length ? `Sin intentar: ${pending.join("; ")}.` : "",
        ]
          .filter(Boolean)
          .join(" ");
        return this.close(row.id, { status: "failed", error, actor });
      }
      applied.push(call.summary);
    }
    return this.close(row.id, { status: "executed", actor });
  }

  /** Ejecuta una operación propuesta con la sesión de quien confirma. null si fue bien. */
  private async runOperation(
    actor: Actor,
    call: ResolvedOperation,
    secrets: Record<string, string>,
  ): Promise<string | null> {
    const operation = findOperation(call.operation);
    if (!operation) return `Esa operación ya no existe: ${call.operation}`;
    const body =
      call.secrets.length && call.body && typeof call.body === "object"
        ? {
            ...(call.body as Record<string, unknown>),
            ...Object.fromEntries(call.secrets.map((name) => [name, secrets[name]])),
          }
        : call.secrets.length
          ? Object.fromEntries(call.secrets.map((name) => [name, secrets[name]]))
          : call.body;
    const result = await this.api
      .call(operation, { cookie: actor.cookie ?? "", params: call.params, query: call.query, body })
      .catch((error: unknown) => ({ status: 400, body: { message: (error as Error).message } }));
    if (result.status < 300) return null;
    const message = (result.body as { message?: unknown } | null)?.message;
    return typeof message === "string" ? message : `La operación respondió ${result.status}`;
  }

  /**
   * Las herramientas de consulta del modelo: el catálogo, el detalle de una operación y leer
   * datos. Leer va por la ruta GET con la sesión de la persona: ve lo mismo que vería ella.
   */
  async runTool(actor: Actor, tool: string, input: unknown): Promise<unknown> {
    const args = (input ?? {}) as Record<string, unknown>;
    if (tool === "list_operations") {
      // Sin grupo, solo los grupos: el catálogo entero en cada pregunta saldría caro.
      const area = typeof args.area === "string" ? args.area.trim().toLowerCase() : "";
      if (!area) return { areas: operationAreas(), next: "Pide un grupo con «area»." };
      const found = operations()
        .filter((operation) => operation.area.toLowerCase().includes(area))
        .map(({ id, summary, readOnly }) => ({ id, summary, readOnly }));
      return found.length
        ? found
        : { error: `No hay un grupo «${args.area}».`, areas: operationAreas() };
    }
    const operation = typeof args.operation === "string" ? findOperation(args.operation) : null;
    if (!operation) return { error: "No existe esa operación. Usa list_operations." };
    if (tool === "describe_operation") {
      const { id, summary, readOnly, pathParams, query, body, secrets } = operation;
      return { id, summary, readOnly, pathParams, query, body, secretsAskedAtConfirm: secrets };
    }
    if (tool === "read") {
      if (!operation.readOnly) return { error: "Eso cambia datos: usa propose_operation." };
      const result = await this.api.call(operation, {
        cookie: actor.cookie ?? "",
        params: args.params as Record<string, string> | undefined,
        query: args.query as Record<string, unknown> | undefined,
      });
      return result.status < 300 ? result.body : { error: result.body, status: result.status };
    }
    return { error: `Herramienta desconocida: ${tool}` };
  }

  async reject(actor: Actor, id: string): Promise<AiAction> {
    const row = await this.lockProposal(id);
    return this.close(row.id, { status: "rejected", actor });
  }

  /** Las últimas propuestas del hotel: el registro de lo que hizo la IA y quién lo decidió. */
  async history(): Promise<AiAction[]> {
    // Lo que sugirió una revisión y nadie decidió no es historia: se sustituye en la siguiente.
    const rows = await this.db
      .select()
      .from(aiActions)
      .where(or(isNull(aiActions.reviewId), ne(aiActions.status, "proposed")))
      .orderBy(desc(aiActions.createdAt))
      .limit(30);
    return this.toActions(rows);
  }

  // ─── La revisión del hotel: lo que mejoraría la IA ─────────────────────────────

  /**
   * Revisiones en curso por hotel: dos pestañas abiertas no pagan dos revisiones. Y el último
   * fallo de cada hotel, para enseñarlo hasta que se vuelva a revisar.
   */
  private readonly reviewing = new Set<string>();
  private readonly reviewFailures = new Map<string, string>();

  /** La última revisión, con sus propuestas como estén ahora, y si toca revisar otra vez. */
  async reviewState(hotelId: string, role: Role): Promise<AiReviewState> {
    const { today } = await this.context(hotelId);
    const [last] = await this.db
      .select()
      .from(aiReviews)
      .orderBy(desc(aiReviews.createdAt))
      .limit(1);
    const running = this.reviewing.has(hotelId);
    const failed = this.reviewFailures.get(hotelId) ?? null;
    const allowed = await this.usage.allowsAutoReview(hotelId);
    if (!last) return { review: null, due: !running && !failed && allowed, running, failed };
    const fingerprint = await hotelFingerprint(this.db, today);
    const old = Date.now() - last.createdAt.getTime() >= AI_REVIEW_MIN_MINUTES * 60_000;
    const ids = last.suggestions.map((suggestion) => suggestion.actionId);
    const actions = ids.length
      ? await this.toActions(
          await this.db.select().from(aiActions).where(inArray(aiActions.id, ids)),
        )
      : [];
    const byId = new Map(actions.map((action) => [action.id, action]));
    return {
      review: {
        id: last.id,
        createdAt: last.createdAt.toISOString(),
        summary: last.summary,
        suggestions: last.suggestions.flatMap((suggestion) => {
          const action = byId.get(suggestion.actionId);
          if (!action) return [];
          // Quien no puede aplicarla la ve igual (sabe qué pasa), sin botón de confirmar.
          const canConfirm = action.calls.every(
            (call) =>
              !(call.tool in TOOL_ROLES) ||
              TOOL_ROLES[call.tool as keyof typeof TOOL_ROLES].includes(role),
          );
          return [{ title: suggestion.title, why: suggestion.why, action, canConfirm }];
        }),
      },
      due: !running && allowed && old && fingerprint !== last.fingerprint,
      running,
      failed,
    };
  }

  /**
   * Revisa el hotel si toca (o si se pide con `force`). Tarda lo que tarde el modelo (a veces
   * más de un minuto), así que no se espera: contesta al momento con «revisando» y la web
   * pregunta hasta que acaba. Cada mejora queda como propuesta normal, para un clic.
   */
  async review(hotelId: string, actor: Actor, force: boolean): Promise<AiReviewState> {
    const state = await this.reviewState(hotelId, actor.role);
    if (state.running || (!force && !state.due)) return state;
    // Quien la pide se entera ya de que no quedan; la automática ni empieza (`due`).
    await this.usage.check({ hotelId, userId: actor.userId, kind: "review" });
    this.reviewing.add(hotelId);
    this.reviewFailures.delete(hotelId);
    outsideRequest(() => {
      void this.runReview(hotelId, actor)
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.warn(`La revisión del hotel ${hotelId} falló: ${message}`);
          this.reviewFailures.set(hotelId, message);
        })
        .finally(() => this.reviewing.delete(hotelId));
    });
    return { ...state, due: false, running: true, failed: null };
  }

  /** Con la base en tramos cortos: leer el hotel, preguntar al modelo (sin base) y guardar. */
  private async runReview(hotelId: string, actor: Actor) {
    const seen = await withHotel(this.root, hotelId, async () => {
      const context = await this.context(hotelId);
      // Lo descartado en las revisiones del último mes no se vuelve a proponer.
      const declined = (
        await this.db
          .selectDistinct({ title: aiActions.prompt })
          .from(aiActions)
          .where(
            and(
              isNotNull(aiActions.reviewId),
              eq(aiActions.status, "rejected"),
              gt(aiActions.createdAt, new Date(Date.now() - 30 * 24 * 3_600_000)),
            ),
          )
          .limit(30)
      ).map((row) => row.title);
      return {
        context,
        declined,
        privacy: await this.privacyFor(declined),
        facts: await this.facts(context.today),
        fingerprint: await hotelFingerprint(this.db, context.today),
        snapshot: await hotelSnapshot(this.db, context.today),
      };
    });
    const { privacy } = seen;
    const answer = await this.gateway.withAi(
      { hotelId, userId: actor.userId, kind: "review" },
      (client) =>
        client.review({
          context: { ...seen.context, facts: seen.facts },
          snapshot: privacy.hideText(seen.snapshot),
          declined: seen.declined.map((title) => privacy.hideText(title)),
          tools: aiToolDefinitions(),
          runTool: async (tool, input) =>
            privacy.hide(await this.runTool(actor, tool, privacy.show(input))),
        }),
    );
    const result = privacy.show(answer);
    await withHotel(this.root, hotelId, async () => {
      const now = new Date();
      // Lo que propuso la revisión anterior y nadie decidió caduca: esta lo sustituye.
      await this.db
        .update(aiActions)
        .set({ expiresAt: now })
        .where(and(isNotNull(aiActions.reviewId), eq(aiActions.status, "proposed")));
      const reviewId = randomUUID();
      const suggestions: { actionId: string; title: string; why: string }[] = [];
      for (const suggestion of result.suggestions) {
        // La revisión es del hotel, no de quien la abrió: se resuelve como dirección, y al
        // confirmar se vuelve a comprobar el rol de quien pulsa (precios, solo dirección).
        const { resolved, problem } = await this.resolveProposal(
          hotelId,
          { ...actor, role: "owner" },
          { reply: suggestion.why, calls: suggestion.calls },
        );
        // Una mejora que no se puede aplicar tal cual no se enseña: sería ruido.
        if (problem || resolved.length === 0) {
          this.logger.warn(
            `Mejora descartada («${suggestion.title}»): ${problem ?? "sin cambios"}`,
          );
          continue;
        }
        const [row] = await this.db
          .insert(aiActions)
          .values({
            hotelId,
            createdBy: actor.userId,
            reviewId,
            prompt: suggestion.title,
            reply: suggestion.why,
            status: "proposed",
            calls: resolved,
            expiresAt: new Date(now.getTime() + AI_REVIEW_TTL_HOURS * 3_600_000),
          })
          .returning({ id: aiActions.id });
        if (row)
          suggestions.push({ actionId: row.id, title: suggestion.title, why: suggestion.why });
      }
      await this.db.insert(aiReviews).values({
        id: reviewId,
        hotelId,
        fingerprint: seen.fingerprint,
        summary: result.summary.slice(0, 500),
        suggestions,
        createdBy: actor.userId,
      });
    });
  }

  private async execute(hotelId: string, call: ResolvedShortcut) {
    const reservationId = call.ids.reservationId ?? "";
    switch (call.tool) {
      case "assign_room":
        await this.reservations.move(hotelId, reservationId, {
          roomId: call.ids.roomId ?? null,
          ...(call.ids.roomTypeId ? { roomTypeId: call.ids.roomTypeId } : {}),
        });
        return;
      case "move_reservation":
        await this.reservations.move(hotelId, reservationId, {
          checkIn: call.input.checkIn,
          checkOut: call.input.checkOut,
        });
        return;
      case "cancel_reservation":
        await this.reservations.cancel(hotelId, reservationId);
        return;
      case "set_price":
        await this.rates.bulkSet(hotelId, {
          ratePlanId: call.ids.ratePlanId ?? "",
          roomTypeIds: [call.ids.roomTypeId ?? ""],
          from: call.input.from,
          to: call.input.to,
          weekdays: [],
          amountCents: call.input.amountCents,
          minStay: 1,
        });
        return;
    }
  }

  /** Bloquea la propuesta: dos clics en «Confirmar» no la ejecutan dos veces. */
  private async lockProposal(id: string) {
    const [row] = await this.db.select().from(aiActions).where(eq(aiActions.id, id)).for("update");
    if (!row) {
      throw new NotFoundException(apiError("aiActionNotFound", "Esa propuesta no existe"));
    }
    if (row.status !== "proposed") {
      throw new ConflictException(
        apiError("aiActionClosed", "Esa propuesta ya se confirmó, se descartó o caducó"),
      );
    }
    return row;
  }

  private async close(
    id: string,
    change: {
      status: "executed" | "rejected" | "failed" | "expired";
      error?: string;
      actor?: Actor;
    },
  ) {
    const decided = change.status !== "expired";
    const [row] = await this.db
      .update(aiActions)
      .set({
        status: change.status,
        error: change.error ?? null,
        decidedBy: decided ? (change.actor?.userId ?? null) : null,
        decidedAt: decided ? new Date() : null,
      })
      .where(eq(aiActions.id, id))
      .returning();
    if (!row) throw new Error("UPDATE sin fila devuelta");
    return this.toAction(row);
  }

  private async toAction(row: ActionRow): Promise<AiAction> {
    const [action] = await this.toActions([row]);
    if (!action) throw new Error("Propuesta sin convertir");
    return action;
  }

  private async toActions(rows: ActionRow[]): Promise<AiAction[]> {
    const ids = [
      ...new Set(rows.flatMap((row) => [row.createdBy, row.decidedBy ?? row.createdBy])),
    ];
    const names = new Map(
      ids.length
        ? (
            await this.db
              .select({ id: users.id, name: users.name })
              .from(users)
              .where(inArray(users.id, ids))
          ).map((user) => [user.id, user.name])
        : [],
    );
    return rows.map((row) => ({
      id: row.id,
      status: row.status,
      prompt: row.prompt,
      reply: row.reply,
      calls: (row.calls as ResolvedCall[]).map((call) => ({
        tool: call.tool,
        summary: call.summary,
        secrets: call.secrets ?? [],
        grave: isGrave(call),
      })),
      error: row.error,
      createdBy: names.get(row.createdBy) ?? "",
      decidedBy: row.decidedBy ? (names.get(row.decidedBy) ?? "") : null,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    }));
  }

  // ─── Mensajes ──────────────────────────────────────────────────────────────

  /** Un borrador para copiar y enviar desde el correo del hotel. hostar.ia no envía nada. */
  async draft(
    hotelId: string,
    userId: string,
    reservationId: string,
    input: DraftRequest,
  ): Promise<MessageDraft> {
    const [row] = await this.db
      .select({
        code: reservations.code,
        guestName: reservations.guestName,
        checkIn: reservations.checkIn,
        checkOut: reservations.checkOut,
        totalCents: reservations.totalCents,
        roomTypeName: roomTypes.name,
        hotelName: hotels.name,
        hotelAddress: hotels.address,
      })
      .from(reservations)
      .innerJoin(roomTypes, eq(roomTypes.id, reservations.roomTypeId))
      .innerJoin(hotels, eq(hotels.id, reservations.hotelId))
      .where(eq(reservations.id, reservationId));
    if (!row) throw new NotFoundException(apiError("reservationNotFound", "Reserva no encontrada"));
    const facts = {
      hotelName: row.hotelName,
      hotelAddress: row.hotelAddress,
      // Al huésped se le saluda por el nombre, no por los apellidos.
      guestName: row.guestName.split(" ")[0] ?? row.guestName,
      code: `R-${String(row.code).padStart(4, "0")}`,
      checkIn: longDate(row.checkIn, input.language),
      checkOut: longDate(row.checkOut, input.language),
      nights: stayNights(row.checkIn, row.checkOut).length,
      roomTypeName: row.roomTypeName,
      total: euros(row.totalCents),
    };
    const privacy = new PersonalData();
    const draft = await this.gateway.withAi({ hotelId, userId, kind: "draft" }, (client) =>
      client.draftMessage({
        purpose: input.purpose,
        language: input.language,
        facts: { ...facts, ...(privacy.hide({ guestName: facts.guestName }) as object) },
      }),
    );
    return messageDraftSchema.parse(privacy.show(draft));
  }

  // ─── Importar reservas ─────────────────────────────────────────────────────
}
