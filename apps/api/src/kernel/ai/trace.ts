import { HttpException, HttpStatus, Injectable, Logger } from "@nestjs/common";
import type { ModelReply, Usage } from "./model.js";

/** One thing the AI did for an answer. Never what was said or looked up: that is personal. */
export type Step =
  | ({ kind: "model"; ms: number; stop: ModelReply["stop"] | "error" } & Usage)
  | { kind: "tool"; name: string; ms: number; failed: boolean };

/** Why a hotel may not ask now: the platform turned it off, or the month's limit is reached. */
type Blocked = "off" | "limit";

const NOT_NOW = {
  off: [HttpStatus.FORBIDDEN, "aiOff", "The AI is turned off for this hotel."],
  limit: [HttpStatus.TOO_MANY_REQUESTS, "aiLimit", "The AI reached its limit for this month."],
} as const;

type Source = "staff" | "guest";
export type Outcome = "answered" | "refused" | "tooManySteps" | "failed";

export type Trace = {
  source: Source;
  hotelId: string;
  /** No one for a guest: they have no account. */
  userId: string | null;
  model: string | null;
  outcome: Outcome;
  ms: number;
  steps: Step[];
};

const NOTHING = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

/** The trace of one answer while it is being made. */
export class Recording {
  readonly steps: Step[] = [];
  model: string | null = null;
  outcome: Outcome = "answered";

  async ask(call: () => Promise<ModelReply>) {
    const started = Date.now();
    try {
      const reply = await call();
      this.model = reply.model;
      const ms = Date.now() - started;
      this.steps.push({ kind: "model", ms, stop: reply.stop, ...reply.usage });
      return reply;
    } catch (error) {
      this.steps.push({ kind: "model", ms: Date.now() - started, stop: "error", ...NOTHING });
      throw error;
    }
  }

  async use<T extends { isError: boolean }>(name: string, work: () => Promise<T>) {
    const started = Date.now();
    const result = await work();
    const ms = Date.now() - started;
    this.steps.push({ kind: "tool", name, ms, failed: result.isError });
    return result;
  }
}

/** Where traces go is registered by whoever keeps them: those who answer do not know it. */
@Injectable()
export class Tracer {
  private readonly logger = new Logger(Tracer.name);
  private keep: ((trace: Trace) => Promise<unknown>) | undefined;

  private gate: ((hotelId: string) => Promise<Blocked | undefined>) | undefined;

  /** Whoever counts the spending says whether a hotel may still ask. */
  blockWith(gate: (hotelId: string) => Promise<Blocked | undefined>) {
    this.gate = gate;
  }

  async blocked(hotelId: string) {
    return this.gate?.(hotelId);
  }

  private switchedOff: ((hotelId: string) => Promise<boolean>) | undefined;

  offWith(check: (hotelId: string) => Promise<boolean>) {
    this.switchedOff = check;
  }

  /** What a screen asks before offering the AI: cheaper than adding up the month. */
  async isOff(hotelId: string) {
    return (await this.switchedOff?.(hotelId)) ?? false;
  }

  keepWith(keep: (trace: Trace) => Promise<unknown>) {
    this.keep = keep;
  }

  async run<T>(
    who: Pick<Trace, "source" | "hotelId" | "userId">,
    work: (recording: Recording) => Promise<T>,
  ): Promise<T> {
    const why = await this.blocked(who.hotelId);
    if (why) {
      const [status, code, message] = NOT_NOW[why];
      const rest = "Everything still works from the forms and screens.";
      throw new HttpException({ code, message: `${message} ${rest}` }, status);
    }
    const recording = new Recording();
    const started = Date.now();
    try {
      return await work(recording);
    } catch (error) {
      recording.outcome = "failed";
      throw error;
    } finally {
      const { model, outcome, steps } = recording;
      // Losing a trace must never lose the answer.
      await this.keep?.({ ...who, model, outcome, steps, ms: Date.now() - started }).catch(
        (error: Error) => this.logger.warn(`Trace not kept: ${error.name}`),
      );
    }
  }
}
