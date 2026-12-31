import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { setupApp } from "./app.setup.js";

const app = await NestFactory.create(AppModule, { bodyParser: false });
const env = await setupApp(app);
await app.listen(env.API_PORT);
console.log(`hostaria listening; sign in at ${env.PUBLIC_URL}`);
