import { HttpException, Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import type { Env } from "../../kernel/config/env.js";
import { ENV } from "../../kernel/db/tokens.js";
import { McpRegistry, mcpText } from "../../kernel/mcp/registry.js";
import { ActivityService } from "../activity/index.js";
import { staffSchema } from "./hotel.js";
import { HotelsService } from "./hotels.service.js";
import { INVITE_STAFF } from "./staff.service.js";

@Injectable()
export class HotelsMcpTools implements OnModuleInit {
  constructor(
    private readonly registry: McpRegistry,
    private readonly hotels: HotelsService,
    private readonly activity: ActivityService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit() {
    this.registry.add((server, actor) => {
      server.registerTool(
        "list_hotels",
        {
          description: "Returns the hotels the signed-in user can reach, with their role in each.",
          annotations: { readOnlyHint: true },
        },
        async () => mcpText(JSON.stringify(await this.hotels.list(actor))),
      );
      server.registerTool(
        "invite_staff",
        {
          description:
            "Proposes adding a person to a hotel's team. It does NOT invite them: it stays pending until the user confirms it on screen. Tell them where to confirm and do not claim it is done.",
          inputSchema: { hotelId: z.uuid().describe("From list_hotels"), ...staffSchema.shape },
        },
        async ({ hotelId, ...person }) => {
          try {
            const hotel = await this.hotels.assertCanManage(actor, hotelId);
            const proposal = await this.activity.propose({
              userId: actor.user.id,
              clientName: actor.clientName ?? "Application",
              kind: INVITE_STAFF,
              payload: { hotelId, hotel: hotel.name, ...person },
            });
            if (!proposal) return mcpText("There are too many unconfirmed changes.", true);
          } catch (error) {
            if (error instanceof HttpException) return mcpText(error.message, true);
            throw error;
          }
          return mcpText(
            `Proposal created, nobody was invited yet. Confirm it at ${this.env.PUBLIC_URL}/account (expires in 30 minutes).`,
          );
        },
      );
    });
  }
}
