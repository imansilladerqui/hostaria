import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from "@nestjs/common";
import type { Request } from "express";
import { Access } from "../../kernel/http/access.js";
import { ZodPipe } from "../../kernel/http/zodPipe.js";
import { WindowCounter } from "../../kernel/windowCounter.js";
import { GuestService } from "./guest.service.js";
import { GuestChatService } from "./guestChat.service.js";
import { KeysService } from "./keys.service.js";
import {
  type ChatInput,
  type CheckinInput,
  chatSchema,
  checkinSchema,
  requestSchema,
  roomChoiceSchema,
  sessionSchema,
} from "./traveller.js";

const WINDOW_MS = 10 * 60 * 1000;
/** Far above what filling a form takes. */
const MAX_PER_TOKEN = 120;
/** Wrong links, keys or requests for a link from one address: past this, it is guessing. */
const MAX_FAILURES = 30;
const MAX_REQUESTS = 10;
/** A hotel's server speaks for all its guests. */
const MAX_PER_KEY = 600;

const tooMany = () =>
  new HttpException(
    { code: "tooMany", message: "Too many requests. Try again in a few minutes." },
    HttpStatus.TOO_MANY_REQUESTS,
  );

const header = (request: Request, scheme: "Checkin" | "Hotel") =>
  new RegExp(`^${scheme} ([\\w-]{20,100})$`).exec(request.headers.authorization ?? "")?.[1] ?? "";

/**
 * The public API of online check-in. A guest needs only the link of their booking, sent in a
 * header so it is in no address. A hotel's server signs with its key to get that link's token.
 */
@Access("public")
@Controller("api/checkin")
export class GuestController {
  private readonly tokens = new WindowCounter(WINDOW_MS);
  private readonly failures = new WindowCounter(WINDOW_MS);
  private readonly requests = new WindowCounter(WINDOW_MS);
  private readonly keyCalls = new WindowCounter(WINDOW_MS);

  constructor(
    private readonly guests: GuestService,
    private readonly keys: KeysService,
    private readonly chats: GuestChatService,
  ) {}

  /** Runs a guest's call, counting it for its link and, if the link is wrong, for its sender. */
  private async withToken<T>(request: Request, work: (token: string) => Promise<T>) {
    const ip = request.ip ?? "";
    const token = header(request, "Checkin");
    if (this.failures.count(ip) >= MAX_FAILURES) throw tooMany();
    if (token && this.tokens.increment(token) > MAX_PER_TOKEN) throw tooMany();
    try {
      return await work(token);
    } catch (error) {
      const wrong = error instanceof HttpException && error.getStatus() === HttpStatus.NOT_FOUND;
      if (wrong) this.failures.increment(ip);
      throw error;
    }
  }

  @Get("stay")
  show(@Req() request: Request) {
    return this.withToken(request, (token) => this.guests.show(token));
  }

  @Put("stay")
  @HttpCode(204)
  async save(@Req() request: Request, @Body(new ZodPipe(checkinSchema)) body: CheckinInput) {
    await this.withToken(request, (token) => this.guests.save(token, body));
  }

  @Post("chat")
  @HttpCode(200)
  chat(@Req() request: Request, @Body(new ZodPipe(chatSchema)) body: ChatInput) {
    return this.withToken(request, (token) => this.chats.reply(token, body));
  }

  @Get("rooms")
  rooms(@Req() request: Request) {
    return this.withToken(request, (token) => this.guests.rooms(token));
  }

  @Put("room")
  @HttpCode(204)
  async choose(
    @Req() request: Request,
    @Body(new ZodPipe(roomChoiceSchema)) body: { roomId: string },
  ) {
    await this.withToken(request, (token) => this.guests.choose(token, body.roomId));
  }

  @Get("hotels/:hotelId")
  hotel(@Param("hotelId", ParseUUIDPipe) hotelId: string) {
    return this.guests.hotel(hotelId);
  }

  /** Always the same answer: it does not tell whether such a booking exists. */
  @Post("request")
  @HttpCode(202)
  async request(
    @Req() request: Request,
    @Body(new ZodPipe(requestSchema)) body: { hotelId: string; code: string; email: string },
  ) {
    if (this.requests.increment(request.ip ?? "") > MAX_REQUESTS) throw tooMany();
    await this.guests.request(body.hotelId, body.code, body.email);
  }

  @Post("session")
  @HttpCode(200)
  async session(
    @Req() request: Request,
    @Body(new ZodPipe(sessionSchema)) body: { code: string; email: string },
  ) {
    const ip = request.ip ?? "";
    if (this.failures.count(ip) >= MAX_FAILURES) throw tooMany();
    const key = header(request, "Hotel");
    const hotelId = key ? await this.keys.hotelOf(key) : undefined;
    if (!hotelId) {
      this.failures.increment(ip);
      throw new HttpException(
        { code: "badKey", message: "That key does not work" },
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (this.keyCalls.increment(hotelId) > MAX_PER_KEY) throw tooMany();
    return this.guests.session(hotelId, body.code, body.email);
  }
}
