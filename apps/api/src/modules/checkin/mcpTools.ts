import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { McpRegistry, mcpJson } from "../../kernel/mcp/registry.js";
import { DeskService } from "./desk.service.js";

@Injectable()
export class CheckinMcpTools implements OnModuleInit {
  constructor(
    private readonly registry: McpRegistry,
    private readonly desk: DeskService,
  ) {}

  onModuleInit() {
    this.registry.add((server, actor) => {
      server.registerTool(
        "online_checkin_status",
        {
          description:
            "Returns the stays still to come or in the house and how far each online check-in is: pending (not sent), sent, or done, with travellers and arrival time.",
          inputSchema: { hotelId: z.uuid().describe("From list_hotels") },
          annotations: { readOnlyHint: true },
        },
        async ({ hotelId }) =>
          mcpJson(async () => {
            const { stays, settings } = await this.desk.overview(actor, hotelId);
            // Only what answers the question: no emails, codes or keys.
            return {
              enabled: settings.enabled,
              stays: stays.map(
                ({ bookingId, guest, room, checkIn, progress, travellers, arrivalTime }) => ({
                  bookingId,
                  guest,
                  room,
                  checkIn,
                  progress,
                  travellers,
                  arrivalTime,
                }),
              ),
            };
          }),
      );
      server.registerTool(
        "send_checkin_link",
        {
          description:
            "Proposes emailing a guest the link to do their check-in online. Nothing is sent until the user confirms it on screen.",
          inputSchema: {
            hotelId: z.uuid().describe("From list_hotels"),
            bookingId: z.uuid().describe("From online_checkin_status"),
          },
        },
        async ({ hotelId, bookingId }) =>
          mcpJson(() => this.desk.proposeLink(actor, hotelId, bookingId)),
      );
    });
  }
}
