import { Module } from "@nestjs/common";
import { PlatformModule } from "../platform/platform.module.js";
import {
  PlatformTranslationsController,
  TranslationsController,
} from "./translations.controller.js";
import { TranslationsService } from "./translations.service.js";

@Module({
  imports: [PlatformModule],
  controllers: [TranslationsController, PlatformTranslationsController],
  providers: [TranslationsService],
})
export class TranslationsModule {}
