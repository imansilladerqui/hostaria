import { HttpStatus } from "@nestjs/common";
import type { Executor } from "../../kernel/db/client.js";
import type { Actor } from "../../kernel/http/actor.js";
import type { ActivityService } from "../activity/index.js";
import { fail } from "./hotels.service.js";

export const notFound = () => fail(HttpStatus.NOT_FOUND, "notFound", "Not found");

/** Postgres says which rule was broken; the driver's error sits under Drizzle's. */
export const brokenRule = (error: unknown) =>
  (error as { cause?: { code?: string } } | undefined)?.cause?.code;
export const UNIQUE = "23505";
export const FOREIGN_KEY = "23503";
export const OVERLAP = "23P01";

export const logAction = (
  activity: ActivityService,
  executor: Executor,
  actor: Actor,
  action: string,
  detail: { hotelId: string; hotel: string; item?: string; [key: string]: string | undefined },
) =>
  activity.record(executor, {
    userId: actor.user.id,
    actorName: actor.user.name,
    channel: actor.channel,
    clientName: actor.clientName,
    action,
    detail: detail as Record<string, string>,
  });
