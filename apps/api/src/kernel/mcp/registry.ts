import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { HttpException, Injectable } from "@nestjs/common";
import type { z } from "zod";
import type { Actor } from "../http/actor.js";

type Register = (server: McpServer, actor: Actor) => void;

type Answer = { content: { type: "text"; text: string }[]; isError?: boolean };

/** A tool as our own assistant sees it: the same one an external assistant gets. */
export type Tool = {
  name: string;
  description: string;
  inputSchema: z.ZodRawShape;
  readOnly: boolean;
  run: (input: Record<string, unknown>) => Promise<Answer>;
};

/** Each module adds its own MCP tools here; the server does not need to know the modules. */
@Injectable()
export class McpRegistry {
  private readonly modules: Register[] = [];

  add(register: Register) {
    this.modules.push(register);
  }

  apply(server: McpServer, actor: Actor) {
    for (const register of this.modules) register(server, actor);
  }

  /** Every module's tools for this person, to call without going through the protocol. */
  tools(actor: Actor) {
    const tools: Tool[] = [];
    const collector = {
      registerTool: (
        name: string,
        config: {
          description?: string;
          inputSchema?: z.ZodRawShape;
          annotations?: { readOnlyHint?: boolean };
        },
        run: Tool["run"],
      ) => {
        tools.push({
          name,
          description: config.description ?? "",
          inputSchema: config.inputSchema ?? {},
          readOnly: config.annotations?.readOnlyHint === true,
          run,
        });
      },
    };
    this.apply(collector as unknown as McpServer, actor);
    return tools;
  }
}

/** What a tool answers with: data as JSON, or the reason it was refused. */
export const mcpJson = async (work: () => Promise<unknown>) => {
  try {
    return mcpText(JSON.stringify(await work()));
  } catch (error) {
    if (error instanceof HttpException) return mcpText(error.message, true);
    throw error;
  }
};

export const mcpText = (value: string, isError = false) => ({
  content: [{ type: "text" as const, text: value }],
  isError,
});
