import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { lt, sql } from "drizzle-orm";
import type { Database } from "../../kernel/db/client.js";
import { DB } from "../../kernel/db/tokens.js";
import { oauthRecords, sessions } from "./schema.js";

const EVERY_MS = 60 * 60 * 1000;
/** A registered application nobody authorized is forgotten after this long. */
const UNUSED_CLIENT_SECONDS = 24 * 60 * 60;

/** Removes what has expired, so the database does not grow forever. */
@Injectable()
export class CleanupService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(CleanupService.name);
  private timer?: NodeJS.Timeout;

  constructor(@Inject(DB) private readonly db: Database) {}

  async onApplicationBootstrap() {
    await this.run();
    this.timer = setInterval(
      () => void this.run().catch((error: Error) => this.logger.warn(error.message)),
      EVERY_MS,
    );
    this.timer.unref();
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  async run() {
    const now = new Date();
    await this.db.delete(sessions).where(lt(sessions.expiresAt, now));
    await this.db.delete(oauthRecords).where(lt(oauthRecords.expiresAt, now));
    const oldest = Math.floor(now.getTime() / 1000) - UNUSED_CLIENT_SECONDS;
    await this.db.execute(sql`
      delete from ${oauthRecords} as client
      where client.model = 'Client'
        and (client.payload->>'client_id_issued_at')::bigint < ${oldest}
        and not exists (
          select 1 from ${oauthRecords} as access
          where access.model = 'Grant' and access.payload->>'clientId' = client.id
        )`);
  }
}
