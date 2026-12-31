import {
  createParamDecorator,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  SetMetadata,
} from "@nestjs/common";
import type { Request } from "express";
import type { Actor } from "./actor.js";

export const SESSION_COOKIE = "hostaria_session";

/** `web`: browser session only. `webOrCli`: the terminal too. */
export type AccessKind = "public" | "web" | "webOrCli";
export const ACCESS = "access";
export const Access = (kind: AccessKind) => SetMetadata(ACCESS, kind);

/**
 * What an administrator can still reach before adding their second factor: enough to add it, to
 * see who they are and to sign out. Everything else waits.
 */
export const BEFORE_SECOND_FACTOR = "beforeSecondFactor";
export const BeforeSecondFactor = () => SetMetadata(BEFORE_SECOND_FACTOR, true);

export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<{ actor: Actor }>().actor,
);

export const unauthorized = () =>
  new HttpException(
    { code: "unauthorized", message: "You need to sign in" },
    HttpStatus.UNAUTHORIZED,
  );

export const bearerToken = (request: Request) =>
  /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1];
