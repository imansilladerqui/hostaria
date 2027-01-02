import { HttpException, Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import type { Env } from "../../kernel/config/env.js";
import { ENV } from "../../kernel/db/tokens.js";
import { McpRegistry, mcpJson, mcpText } from "../../kernel/mcp/registry.js";
import { ActivityService } from "../activity/index.js";
import { recordsSchema } from "./booking.js";
import { BookingsService } from "./bookings.service.js";
import { staffSchema } from "./hotel.js";
import { HotelsService } from "./hotels.service.js";
import { ADD_RECORDS, RecordsService, summary } from "./records.service.js";
import { price } from "./room.js";
import { RoomsService, SET_PRICE } from "./rooms.service.js";
import { INVITE_STAFF } from "./staff.service.js";

@Injectable()
export class HotelsMcpTools implements OnModuleInit {
  constructor(
    private readonly registry: McpRegistry,
    private readonly hotels: HotelsService,
    private readonly activity: ActivityService,
    private readonly rooms: RoomsService,
    private readonly records: RecordsService,
    private readonly bookings: BookingsService,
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
        "list_rooms",
        {
          description:
            "Returns a hotel's room categories with their default price per night, and its rooms. A room with its own price overrides its category's. Only for its managers.",
          inputSchema: { hotelId: z.uuid().describe("From list_hotels") },
          annotations: { readOnlyHint: true },
        },
        async ({ hotelId }) => {
          try {
            return mcpText(JSON.stringify(await this.rooms.inventory(actor, hotelId)));
          } catch (error) {
            if (error instanceof HttpException) return mcpText(error.message, true);
            throw error;
          }
        },
      );
      server.registerTool(
        "find_bookings",
        {
          description:
            "Returns the stays touching a range of days: guest name, room, dates, status and price per night. For arrivals, departures and who is in the house.",
          inputSchema: {
            hotelId: z.uuid().describe("From list_hotels"),
            from: z.iso.date().describe("First day, YYYY-MM-DD"),
            to: z.iso.date().describe("Last day, YYYY-MM-DD"),
          },
          annotations: { readOnlyHint: true },
        },
        async ({ hotelId, from, to }) =>
          mcpJson(() => this.bookings.between(actor, hotelId, from, to)),
      );
      server.registerTool(
        "find_free_rooms",
        {
          description: "Returns the rooms free on every night between two dates.",
          inputSchema: {
            hotelId: z.uuid().describe("From list_hotels"),
            checkIn: z.iso.date().describe("Arrival, YYYY-MM-DD"),
            checkOut: z.iso.date().describe("Departure, YYYY-MM-DD"),
          },
          annotations: { readOnlyHint: true },
        },
        async ({ hotelId, checkIn, checkOut }) =>
          mcpJson(() => this.bookings.free(actor, hotelId, checkIn, checkOut)),
      );
      server.registerTool(
        "check_in_guest",
        {
          description:
            "Proposes checking in the guest of a booking at the desk. Call it as soon as asked, with whatever you have: it answers what is still missing, which you then ask for. It does NOT check them in until the user confirms on screen.",
          inputSchema: {
            hotelId: z.uuid().describe("From list_hotels"),
            bookingId: z.uuid().describe("From find_bookings"),
            email: z.string().optional(),
            phone: z.string().optional(),
            country: z.string().optional().describe("Country of residence"),
            document: z.string().optional().describe("Identity document number"),
          },
        },
        async ({ hotelId, bookingId, ...given }) =>
          mcpJson(() => this.bookings.proposeCheckIn(actor, hotelId, bookingId, given)),
      );
      server.registerTool(
        "set_category_price",
        {
          description:
            "Proposes a new default price per night for a room category. It does NOT change it: it stays pending until the user confirms it on screen. Tell them where to confirm and do not claim it is done.",
          inputSchema: {
            hotelId: z.uuid().describe("From list_hotels"),
            categoryId: z.uuid().describe("From list_rooms"),
            price: price.describe("Per night, in the hotel's currency. Null removes it."),
          },
        },
        async ({ hotelId, categoryId, price }) => {
          try {
            await this.hotels.assertCanManage(actor, hotelId);
            const inventory = await this.rooms.inventory(actor, hotelId);
            const category = inventory.categories.find((each) => each.id === categoryId);
            if (!category) return mcpText("There is no such category in this hotel.", true);
            const proposal = await this.activity.propose({
              userId: actor.user.id,
              clientName: actor.clientName ?? "Application",
              kind: SET_PRICE,
              payload: {
                hotelId,
                categoryId,
                price: price === null ? "" : String(price),
                hotel: inventory.name,
                category: category.name,
                currency: inventory.currency,
              },
            });
            if (!proposal) return mcpText("There are too many unconfirmed changes.", true);
          } catch (error) {
            if (error instanceof HttpException) return mcpText(error.message, true);
            throw error;
          }
          return mcpText(
            `Proposal created, the price has not changed yet. Confirm it at ${this.env.PUBLIC_URL}/account (expires in 30 minutes).`,
          );
        },
      );
      server.registerTool(
        "add_records",
        {
          description:
            "Proposes adding room categories, rooms, guests and bookings (with their charges and payments) to a hotel, together. Records name each other (a room its category, a booking its room number). What already exists is skipped. Send large sets in several calls. Nothing is added until the user confirms it on screen: tell them where, and do not claim it is done.",
          inputSchema: { hotelId: z.uuid().describe("From list_hotels"), ...recordsSchema.shape },
        },
        async ({ hotelId, ...records }) => {
          try {
            const input = recordsSchema.parse(records);
            const { hotel, added } = await this.records.rehearse(actor, hotelId, input);
            const proposal = await this.activity.propose({
              userId: actor.user.id,
              clientName: actor.clientName ?? "Application",
              kind: ADD_RECORDS,
              payload: {
                hotelId,
                hotel: hotel.name,
                summary: summary(added),
                records: JSON.stringify(input),
              },
            });
            if (!proposal) return mcpText("There are too many unconfirmed changes.", true);
            return mcpText(
              `Proposal created, nothing was added yet: ${summary(added)}. Confirm it at ${this.env.PUBLIC_URL}/account (expires in 30 minutes).`,
            );
          } catch (error) {
            if (error instanceof HttpException) return mcpText(error.message, true);
            throw error;
          }
        },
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
