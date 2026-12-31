import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Injectable } from "@nestjs/common";
import type { Actor } from "../http/actor.js";

type Register = (server: McpServer, actor: Actor) => void;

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
}

export const mcpText = (value: string, isError = false) => ({
  content: [{ type: "text" as const, text: value }],
  isError,
});
