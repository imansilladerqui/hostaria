import { Controller, Get, HttpException, HttpStatus } from "@nestjs/common";
import { CurrentActor } from "../../kernel/http/access.js";
import type { Actor } from "../../kernel/http/actor.js";
import { StaysService } from "../hotels/index.js";
import { PeopleService } from "../platform/index.js";
import { ConversationsService } from "./conversations.service.js";

/** What the AI did to answer, across hotels. Platform administrators, in the browser only. */
@Controller("api/assistant/traces")
export class TracesController {
  constructor(
    private readonly conversations: ConversationsService,
    private readonly people: PeopleService,
    private readonly stays: StaysService,
  ) {}

  @Get()
  async latest(@CurrentActor() actor: Actor) {
    if (!(await this.people.isAdmin(actor.user.id))) {
      throw new HttpException(
        { code: "adminsOnly", message: "Only an administrator can do that" },
        HttpStatus.FORBIDDEN,
      );
    }
    const traces = await this.conversations.latestTraces();
    const hotels = new Map<string, string>();
    for (const id of new Set(traces.map((trace) => trace.hotelId))) {
      // One hotel that cannot be read must not hide every trace.
      const found = await this.stays.hotel(id).catch(() => undefined);
      if (found) hotels.set(id, found.name);
    }
    const asked = traces.flatMap((trace) => trace.userId ?? []);
    const names = new Map(
      (await this.people.byIds([...new Set(asked)])).map((person) => [person.id, person.name]),
    );
    return traces.map(({ hotelId, userId, ...trace }) => ({
      ...trace,
      hotel: hotels.get(hotelId) ?? "Removed hotel",
      person: userId ? (names.get(userId) ?? "Removed account") : null,
    }));
  }
}
