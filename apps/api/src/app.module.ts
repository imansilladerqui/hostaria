import { Global, Inject, Module, type OnApplicationShutdown } from "@nestjs/common";
import type pg from "pg";
import { type Env, loadEnv } from "./kernel/config/env.js";
import { createDatabase, createPool } from "./kernel/db/client.js";
import { DB, DB_POOL, ENV } from "./kernel/db/tokens.js";
import { HealthController } from "./kernel/http/health.controller.js";
import { createMailClient, MailClient } from "./kernel/mail/mailClient.js";
import { McpRegistry } from "./kernel/mcp/registry.js";
import { ActivityModule } from "./modules/activity/index.js";
import { AssistantModule } from "./modules/assistant/index.js";
import { CheckinModule } from "./modules/checkin/index.js";
import { HotelsModule } from "./modules/hotels/index.js";
import { ImportsModule } from "./modules/imports/index.js";
import { PlatformModule } from "./modules/platform/index.js";

/** What every module can count on: configuration, the database and the MCP tool registry. */
@Global()
@Module({
  providers: [
    { provide: ENV, useFactory: loadEnv },
    { provide: DB_POOL, inject: [ENV], useFactory: (env: Env) => createPool(env.DATABASE_URL) },
    { provide: DB, inject: [DB_POOL], useFactory: createDatabase },
    { provide: MailClient, inject: [ENV], useFactory: createMailClient },
    McpRegistry,
  ],
  exports: [ENV, DB, MailClient, McpRegistry],
})
class KernelModule implements OnApplicationShutdown {
  constructor(@Inject(DB_POOL) private readonly pool: pg.Pool) {}

  async onApplicationShutdown() {
    await this.pool.end();
  }
}

@Module({
  imports: [
    KernelModule,
    ActivityModule,
    PlatformModule,
    HotelsModule,
    CheckinModule,
    AssistantModule,
    ImportsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
