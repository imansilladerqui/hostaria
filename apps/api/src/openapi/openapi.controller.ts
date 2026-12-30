import { Controller, Get } from "@nestjs/common";
import { Public } from "../auth/decorators.js";
import { buildOpenApiDocument, type OpenApiDocument } from "./document.js";

@Controller()
export class OpenApiController {
  private readonly document = buildOpenApiDocument();

  @Public()
  @Get("openapi.json")
  get(): OpenApiDocument {
    return this.document;
  }
}
