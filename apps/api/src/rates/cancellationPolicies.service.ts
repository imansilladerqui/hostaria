import type {
  CancellationPolicy,
  CreateCancellationPolicyInput,
  UpdateCancellationPolicyInput,
} from "@hostaria/shared";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import { apiError } from "../common/apiError.js";
import { type Database, DB } from "../db/client.js";
import { cancellationPolicies } from "../db/schema.js";

const columns = {
  id: cancellationPolicies.id,
  name: cancellationPolicies.name,
  freeCancellationDays: cancellationPolicies.freeCancellationDays,
  penalty: cancellationPolicies.penalty,
};

const notFound = () =>
  new NotFoundException(apiError("policyNotFound", "Política de cancelación no encontrada"));

@Injectable()
export class CancellationPoliciesService {
  constructor(@Inject(DB) private readonly db: Database) {}

  list(hotelId: string): Promise<CancellationPolicy[]> {
    return this.db
      .select(columns)
      .from(cancellationPolicies)
      .where(eq(cancellationPolicies.hotelId, hotelId))
      .orderBy(asc(cancellationPolicies.name));
  }

  async create(hotelId: string, input: CreateCancellationPolicyInput): Promise<CancellationPolicy> {
    const [row] = await this.db
      .insert(cancellationPolicies)
      .values({ ...input, hotelId })
      .returning(columns);
    if (!row) throw new Error("INSERT sin fila devuelta");
    return row;
  }

  async update(
    hotelId: string,
    id: string,
    input: UpdateCancellationPolicyInput,
  ): Promise<CancellationPolicy> {
    const [row] = await this.db
      .update(cancellationPolicies)
      .set(input)
      .where(and(eq(cancellationPolicies.id, id), eq(cancellationPolicies.hotelId, hotelId)))
      .returning(columns);
    if (!row) throw notFound();
    return row;
  }

  /** Si algún plan de tarifa la usa, la clave foránea lo impide y respondemos 409. */
  async remove(hotelId: string, id: string): Promise<void> {
    const deleted = await this.db
      .delete(cancellationPolicies)
      .where(and(eq(cancellationPolicies.id, id), eq(cancellationPolicies.hotelId, hotelId)))
      .returning({ id: cancellationPolicies.id });
    if (deleted.length === 0) throw notFound();
  }
}
