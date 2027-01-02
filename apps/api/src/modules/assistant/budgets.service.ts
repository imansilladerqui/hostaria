import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { costUsd } from "../../kernel/ai/price.js";
import { Tracer } from "../../kernel/ai/trace.js";
import type { Database, Executor } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";
import type { Actor } from "../../kernel/http/actor.js";
import { ActivityService } from "../activity/index.js";
import { StaysService } from "../hotels/index.js";
import { PeopleService } from "../platform/index.js";
import { budgets } from "./schema.js";

/** Each hotel's monthly limit until the platform sets another. */
const DEFAULT_LIMIT_USD = 1;

export type Change = { enabled?: boolean; limitUsd?: number };

type Spent = {
  hotelId: string;
  answers: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

/**
 * What the AI costs each hotel this month (UTC), counted from the traces of staff and guests, and
 * the limit that stops it. Only platform administrators see or change it.
 */
@Injectable()
export class BudgetsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly people: PeopleService,
    private readonly stays: StaysService,
    private readonly activity: ActivityService,
    tracer: Tracer,
  ) {
    tracer.blockWith((hotelId) => this.blocked(hotelId));
    tracer.offWith((hotelId) => this.isOff(hotelId));
  }

  private run<T>(work: (tx: Executor) => Promise<T>) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('role', 'hostaria_assistant', true),
        set_config('assistant.all', 'on', true)`);
      return work(tx);
    });
  }

  private async spent(tx: Executor, hotelId?: string) {
    const only = hotelId ? sql`and hotel_id = ${hotelId}` : sql``;
    const sum = (key: string) =>
      sql.raw(`coalesce(sum((step->>'${key}')::bigint), 0)::float8 as "${key}"`);
    const result = await tx.execute(sql`
      select hotel_id as "hotelId", count(distinct traces.id)::int as answers,
        ${sum("inputTokens")}, ${sum("outputTokens")},
        ${sum("cacheReadTokens")}, ${sum("cacheWriteTokens")}
      from assistant.traces cross join lateral jsonb_array_elements(steps) as step
      where step->>'kind' = 'model' ${only}
        and created_at >= date_trunc('month', now(), 'UTC')
      group by hotel_id`);
    return result.rows as Spent[];
  }

  isOff(hotelId: string) {
    return this.run(async (tx) => {
      const [budget] = await tx.select().from(budgets).where(eq(budgets.hotelId, hotelId));
      return budget?.enabled === false;
    });
  }

  blocked(hotelId: string) {
    return this.run(async (tx) => {
      const [budget] = await tx.select().from(budgets).where(eq(budgets.hotelId, hotelId));
      if (budget && !budget.enabled) return "off" as const;
      const [used] = await this.spent(tx, hotelId);
      const cost = used ? costUsd(used) : 0;
      return cost < (budget?.monthlyUsd ?? DEFAULT_LIMIT_USD) ? undefined : ("limit" as const);
    });
  }

  private async adminOnly(actor: Actor) {
    if (!(await this.people.isAdmin(actor.user.id))) {
      throw new HttpException(
        { code: "adminsOnly", message: "Only an administrator can do that" },
        HttpStatus.FORBIDDEN,
      );
    }
  }

  /** Hotels that spent something or were changed; the rest are on, with the default and zero. */
  async month(actor: Actor) {
    await this.adminOnly(actor);
    const { used, own } = await this.run(async (tx) => ({
      used: await this.spent(tx),
      own: await tx.select().from(budgets),
    }));
    const ids = new Set([...used, ...own].map((each) => each.hotelId));
    const hotels = [...ids].map((hotelId) => {
      const spent = used.find((each) => each.hotelId === hotelId);
      const budget = own.find((each) => each.hotelId === hotelId);
      return {
        hotelId,
        enabled: budget?.enabled ?? true,
        answers: spent?.answers ?? 0,
        spentUsd: spent ? costUsd(spent) : 0,
        limitUsd: budget?.monthlyUsd ?? DEFAULT_LIMIT_USD,
      };
    });
    return { defaultUsd: DEFAULT_LIMIT_USD, hotels };
  }

  /** Only what is given changes: turning off keeps the limit for when it is on again. */
  async set(actor: Actor, hotelId: string, change: Change) {
    await this.adminOnly(actor);
    const { hotel } = await this.stays.access(actor, hotelId);
    const { enabled, limitUsd: monthlyUsd } = change;
    await this.run(async (tx) => {
      await tx
        .insert(budgets)
        .values({ hotelId, enabled, monthlyUsd })
        .onConflictDoUpdate({ target: budgets.hotelId, set: { enabled, monthlyUsd } });
      // The log is another module's: its own role does not reach it.
      await tx.execute(sql`select set_config('role', 'none', true)`);
      const log = (action: string, item: string) =>
        this.activity.record(tx, {
          userId: actor.user.id,
          actorName: actor.user.name,
          channel: actor.channel,
          clientName: actor.clientName,
          action,
          detail: { hotelId, hotel: hotel.name, item },
        });
      if (enabled !== undefined) await log("ai.switched", enabled ? "on" : "off");
      if (monthlyUsd !== undefined) await log("ai.limitChanged", `$${monthlyUsd.toFixed(2)}`);
    });
  }
}
