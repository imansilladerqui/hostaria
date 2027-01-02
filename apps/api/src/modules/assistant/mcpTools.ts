import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { McpRegistry, mcpJson } from "../../kernel/mcp/registry.js";
import { DocumentsService } from "./documents.service.js";

@Injectable()
export class AssistantMcpTools implements OnModuleInit {
  constructor(
    private readonly registry: McpRegistry,
    private readonly documents: DocumentsService,
  ) {}

  onModuleInit() {
    this.registry.add((server, actor) => {
      server.registerTool(
        "search_documents",
        {
          description:
            "Searches what the hotel wrote down: rules, schedules, services, prices of extras, how things are done. Use it for any such question.",
          inputSchema: {
            hotelId: z.uuid().describe("From list_hotels"),
            query: z
              .string()
              .max(300)
              .describe("Key words and synonyms, in the language the documents are written in"),
          },
          annotations: { readOnlyHint: true },
        },
        async ({ hotelId, query }) => mcpJson(() => this.documents.search(actor, hotelId, query)),
      );
    });
  }
}
