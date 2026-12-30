import {
  TRANSLATION_LOCALES,
  type TranslationLocale,
  type TranslationRow,
  type UpdateTranslationInput,
  updateTranslationSchema,
} from "@hostaria/shared";
import { Body, Controller, Get, NotFoundException, Param, Put } from "@nestjs/common";
import { CurrentSession, PlatformAdmin, Public, WithoutHotel } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { apiError } from "../common/apiError.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { TranslationsService } from "./translations.service.js";

/** Los textos de un idioma, sin sesión: la web los pide para pintar la landing y el panel. */
@Controller("translations")
@Public()
export class TranslationsController {
  constructor(private readonly translations: TranslationsService) {}

  @Get(":locale")
  messages(@Param("locale") locale: string): Promise<Record<string, string>> {
    if (!(TRANSLATION_LOCALES as readonly string[]).includes(locale))
      throw new NotFoundException(apiError("localeNotFound", "Ese idioma no existe"));
    return this.translations.messages(locale as TranslationLocale);
  }
}

/** La pantalla «Traducciones» de la consola: solo el equipo de la plataforma. */
@Controller("platform/translations")
@PlatformAdmin()
@WithoutHotel()
export class PlatformTranslationsController {
  constructor(private readonly translations: TranslationsService) {}

  @Get()
  list(): Promise<TranslationRow[]> {
    return this.translations.list();
  }

  @Put()
  update(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(updateTranslationSchema)) body: UpdateTranslationInput,
  ): Promise<TranslationRow> {
    return this.translations.update(session, body);
  }
}
