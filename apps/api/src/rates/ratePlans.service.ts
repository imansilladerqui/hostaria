import type { CreateRatePlanInput, RatePlan, UpdateRatePlanInput } from "@hostaria/shared";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { type Database, DB } from "../db/client.js";
import { ratePlans } from "../db/schema.js";

const columns = {
  id: ratePlans.id,
  code: ratePlans.code,
  name: ratePlans.name,
  mealPlan: ratePlans.mealPlan,
  cancellationPolicyId: ratePlans.cancellationPolicyId,
  active: ratePlans.active,
};

const notFound = () =>
  new NotFoundException(apiError("ratePlanNotFound", "Plan de tarifa no encontrado"));

@Injectable()
export class RatePlansService {
  constructor(@Inject(DB) private readonly db: Database) {}

  list(hotelId: string): Promise<RatePlan[]> {
    return this.db
      .select(columns)
      .from(ratePlans)
      .where(eq(ratePlans.hotelId, hotelId))
      .orderBy(asc(ratePlans.code));
  }

  async create(hotelId: string, input: CreateRatePlanInput): Promise<RatePlan> {
    const [row] = await this.db
      .insert(ratePlans)
      .values({ ...input, hotelId })
      .returning(columns);
    if (!row) throw new Error("INSERT sin fila devuelta");
    return row;
  }

  async update(hotelId: string, id: string, input: UpdateRatePlanInput): Promise<RatePlan> {
    const [row] = await this.db
      .update(ratePlans)
      .set(input)
      .where(and(eq(ratePlans.id, id), eq(ratePlans.hotelId, hotelId)))
      .returning(columns);
    if (!row) throw notFound();
    return row;
  }

  /** Borrar un plan borra sus precios (ON DELETE CASCADE): sin plan, no significan nada. */
  async remove(hotelId: string, id: string): Promise<void> {
    const deleted = await this.db
      .delete(ratePlans)
      .where(and(eq(ratePlans.id, id), eq(ratePlans.hotelId, hotelId)))
      .returning({ id: ratePlans.id });
    if (deleted.length === 0) throw notFound();
  }
}
