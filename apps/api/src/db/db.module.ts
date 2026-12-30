import { Global, Inject, Module, type OnApplicationShutdown } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import pg from "pg";
import { ENV } from "../config/config.module.js";
import type { Env } from "../config/env.js";
import { createDatabase, createPool, type Database, DB, DB_POOL, DB_ROOT } from "./client.js";
import { HotelScopeInterceptor } from "./hotelScope.interceptor.js";
import { scopedDatabase } from "./hotelScope.js";

/**
 * Módulo global: cualquier servicio puede inyectar la base de datos sin importar este módulo.
 * Al apagar la app se cierra el pool, para no dejar conexiones colgadas en Postgres.
 */
@Global()
@Module({
  providers: [
    { provide: DB_POOL, inject: [ENV], useFactory: (env: Env) => createPool(env.DATABASE_URL) },
    { provide: DB_ROOT, inject: [DB_POOL], useFactory: createDatabase },
    // Lo que inyectan los servicios: dentro de una petición, la transacción de su hotel.
    { provide: DB, inject: [DB_ROOT], useFactory: (root: Database) => scopedDatabase(root) },
    { provide: APP_INTERCEPTOR, useClass: HotelScopeInterceptor },
  ],
  exports: [DB, DB_ROOT],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(DB_POOL) private readonly pool: pg.Pool) {}

  async onApplicationShutdown() {
    await this.pool.end();
  }
}
