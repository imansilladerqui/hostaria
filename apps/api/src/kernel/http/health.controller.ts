import { Controller, Get, Inject } from "@nestjs/common";
import { sql } from "drizzle-orm";
import type { Database } from "../db/client.js";
import { DB } from "../db/tokens.js";
import { Access } from "./access.js";

@Controller("api")
export class HealthController {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Fails when the database does not answer. */
  @Access("public")
  @Get("health")
  async health() {
    await this.db.execute(sql`select 1`);
    return { ok: true };
  }
}
