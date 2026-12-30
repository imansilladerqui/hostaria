import { Controller, Get, Inject, ServiceUnavailableException } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { Public } from "../auth/decorators.js";
import { type Database, DB } from "../db/client.js";

/** El servidor de despliegue llama aquí para saber si la API está viva y llega a la base. */
@Controller("health")
export class HealthController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Public()
  @Get()
  async check() {
    try {
      await this.db.execute(sql`select 1`);
      return { status: "ok" };
    } catch {
      throw new ServiceUnavailableException({ status: "error", database: "unreachable" });
    }
  }
}
