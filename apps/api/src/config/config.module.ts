import { Global, Module } from "@nestjs/common";
import { loadEnv } from "./env.js";

/** Token para inyectar la configuración ya validada: `@Inject(ENV) env: Env`. */
export const ENV = Symbol("ENV");

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => loadEnv() }],
  exports: [ENV],
})
export class ConfigModule {}
