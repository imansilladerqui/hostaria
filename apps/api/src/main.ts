import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { setupApp } from "./app.setup.js";
import { loadEnv } from "./config/env.js";

const env = loadEnv();
const app = setupApp(await NestFactory.create(AppModule));
await app.listen(env.PORT);
console.log(`hostar.ia API escuchando en http://localhost:${env.PORT}/api`);
