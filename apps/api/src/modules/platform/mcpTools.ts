import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import type { Env } from "../../kernel/config/env.js";
import { ENV } from "../../kernel/db/tokens.js";
import { McpRegistry, mcpText } from "../../kernel/mcp/registry.js";
import { NameChange } from "./nameChange.js";
import { nameSchema } from "./user.js";

@Injectable()
export class PlatformMcpTools implements OnModuleInit {
  constructor(
    private readonly registry: McpRegistry,
    private readonly nameChange: NameChange,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit() {
    this.registry.add((server, actor) => {
      server.registerTool(
        "whoami",
        {
          description: "Returns the name and email of the signed-in user.",
          annotations: { readOnlyHint: true },
        },
        async () => mcpText(JSON.stringify({ name: actor.user.name, email: actor.user.email })),
      );
      server.registerTool(
        "change_name",
        {
          description:
            "Proposes changing the signed-in user's name. It does NOT change it: it stays pending until the user confirms it on screen. Tell them where to confirm and do not claim it is done.",
          inputSchema: { name: nameSchema.describe("The new name, 2 to 120 characters") },
        },
        async ({ name }) => {
          const proposal = await this.nameChange.propose(actor, name);
          if (!proposal) return mcpText("There are too many unconfirmed changes.", true);
          return mcpText(
            `Proposal created, not applied yet. Confirm it at ${this.env.PUBLIC_URL}/account (expires in 30 minutes).`,
          );
        },
      );
    });
  }
}
