import {
  type AiAction,
  type AiChatMessage,
  type AiChatRequest,
  type AiConfirmInput,
  type AiReviewRequest,
  type AiReviewState,
  type ApplyImportInput,
  type ApplyImportResult,
  aiChatRequestSchema,
  aiConfirmSchema,
  aiReviewRequestSchema,
  applyImportSchema,
  type DraftRequest,
  draftRequestSchema,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_FILES,
  type ImportCheck,
  type ImportPreview,
  type ImportReservationsInput,
  type ImportResult,
  importReservationsSchema,
  type MessageDraft,
} from "@hostaria/shared";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UploadedFiles,
  UseInterceptors,
} from "@nestjs/common";
import { AnyFilesInterceptor } from "@nestjs/platform-express";
import type { Request } from "express";
import { CurrentSession, Roles } from "../auth/decorators.js";
import type { SessionContext } from "../auth/sessionContext.js";
import { ZodValidationPipe } from "../common/zodValidation.pipe.js";
import { AiService } from "./ai.service.js";
import { AiImportService } from "./aiImport.service.js";
import { ImportCheckService } from "./importCheck.service.js";

type Upload = { buffer: Buffer; mimetype: string; originalname: string; size: number };

/**
 * Quién pide. La cookie va con él: las operaciones que proponga la IA se ejecutan por su ruta
 * HTTP con esta misma sesión, como si la persona pulsara el botón.
 */
const actor = (session: SessionContext, request?: Request) => ({
  userId: session.user.id,
  role: session.role,
  cookie: request?.headers.cookie ?? "",
});

/**
 * La IA del hotel. Limpieza no la usa: no tiene acciones que proponer. Los archivos llegan en
 * memoria (multer sin disco) y con un tope de tamaño: nada se escribe en el servidor.
 */
@Controller("ai")
@Roles("owner", "reception")
export class AiController {
  constructor(
    private readonly ai: AiService,
    private readonly imports: AiImportService,
    private readonly check: ImportCheckService,
  ) {}

  /** La conversación de quien pregunta. Cada persona ve solo la suya. */
  @Get("chat")
  thread(@CurrentSession() session: SessionContext): Promise<AiChatMessage[]> {
    return this.ai.thread(session.user.id);
  }

  /**
   * POST /api/ai/chat { text } → la pregunta y la respuesta (con su propuesta, si la hay).
   */
  @Post("chat")
  chat(
    @CurrentSession() session: SessionContext,
    @Req() request: Request,
    @Body(new ZodValidationPipe(aiChatRequestSchema)) body: AiChatRequest,
  ): Promise<AiChatMessage[]> {
    return this.ai.chat(session.hotel.id, actor(session, request), body.text);
  }

  @Delete("chat")
  @HttpCode(204)
  async clearChat(@CurrentSession() session: SessionContext): Promise<void> {
    await this.ai.clearThread(session.user.id);
  }

  /** La última revisión del hotel y si toca otra (no llama a la IA). */
  @Get("review")
  reviewState(@CurrentSession() session: SessionContext): Promise<AiReviewState> {
    return this.ai.reviewState(session.hotel.id, session.role);
  }

  /** POST /api/ai/review { force? } → revisa el hotel si cambió algo (o si se pide). */
  @Post("review")
  @HttpCode(200)
  review(
    @CurrentSession() session: SessionContext,
    @Req() request: Request,
    @Body(new ZodValidationPipe(aiReviewRequestSchema)) body: AiReviewRequest,
  ): Promise<AiReviewState> {
    return this.ai.review(session.hotel.id, actor(session, request), body.force);
  }

  @Get("actions")
  history(): Promise<AiAction[]> {
    return this.ai.history();
  }

  @Post("actions/:id/confirm")
  @HttpCode(200)
  confirm(
    @CurrentSession() session: SessionContext,
    @Req() request: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(aiConfirmSchema)) body: AiConfirmInput,
  ): Promise<AiAction> {
    return this.ai.confirm(session.hotel.id, actor(session, request), id, body.secrets);
  }

  @Post("actions/:id/reject")
  @HttpCode(200)
  reject(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<AiAction> {
    return this.ai.reject(actor(session), id);
  }

  @Post("reservations/:id/draft")
  @HttpCode(200)
  draft(
    @CurrentSession() session: SessionContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(draftRequestSchema)) body: DraftRequest,
  ): Promise<MessageDraft> {
    return this.ai.draft(session.hotel.id, session.user.id, id, body);
  }

  /**
   * multipart/form-data con uno o varios archivos (campo «file» o «files»: .xlsx, .xls, .csv…)
   * → la vista previa, sin crear nada.
   */
  @Post("import/preview")
  @Roles("owner")
  @HttpCode(200)
  @UseInterceptors(
    AnyFilesInterceptor({ limits: { fileSize: IMPORT_MAX_BYTES, files: IMPORT_MAX_FILES } }),
  )
  previewImport(
    @CurrentSession() session: SessionContext,
    @UploadedFiles() files: Upload[] | undefined,
  ): Promise<ImportPreview> {
    return this.imports.previewImport(session.hotel.id, files ?? []);
  }

  /**
   * Reimportar y revisar: los mismos archivos que la vista previa, comparados con lo que ya
   * hay aquí. No cambia nada.
   */
  @Post("import/check")
  @Roles("owner")
  @HttpCode(200)
  @UseInterceptors(
    AnyFilesInterceptor({ limits: { fileSize: IMPORT_MAX_BYTES, files: IMPORT_MAX_FILES } }),
  )
  checkImport(
    @CurrentSession() session: SessionContext,
    @UploadedFiles() files: Upload[] | undefined,
  ): Promise<ImportCheck> {
    return this.check.check(session.hotel.id, files ?? []);
  }

  /** Aplica lo que el hotel eligió en la revisión. */
  @Post("import/apply")
  @Roles("owner")
  @HttpCode(200)
  applyImport(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(applyImportSchema)) body: ApplyImportInput,
  ): Promise<ApplyImportResult> {
    return this.check.apply(session.hotel.id, body);
  }

  @Post("import")
  @Roles("owner")
  @HttpCode(200)
  importRows(
    @CurrentSession() session: SessionContext,
    @Body(new ZodValidationPipe(importReservationsSchema)) body: ImportReservationsInput,
  ): Promise<ImportResult> {
    return this.imports.importRows(session.hotel.id, body);
  }
}
