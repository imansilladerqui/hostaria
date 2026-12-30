import "reflect-metadata";
import { inject } from "vitest";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = inject("databaseUrl");
process.env.REDIS_URL = inject("redisUrl");
process.env.COOKIE_SECURE = "false";
// Claves solo para los tests (la base y Redis de Docker se tiran al terminar).
process.env.CHANNEX_API_KEY = "channex_key_solo_para_los_tests";
