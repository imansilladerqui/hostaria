import { HttpException, Logger } from "@nestjs/common";
import type { Response } from "express";
import type { Listener } from "./assistant.service.js";

/** One JSON object per line. */
export const NDJSON = "application/x-ndjson";

/**
 * The answer as lines while it is written: `text` pieces, `reset` to drop them, then `done` with
 * the whole of it. Nothing is sent before the first piece, so what is refused before that (rate
 * limit, AI off) still answers with its own status.
 */
export const streamAnswer = async (
  response: Response,
  answer: (listener: Listener) => Promise<object>,
) => {
  const line = (event: object) => {
    if (!response.headersSent) {
      response.status(200);
      response.setHeader("content-type", `${NDJSON}; charset=utf-8`);
      // `no-transform`: compressing would hold the words back until the end.
      response.setHeader("cache-control", "no-cache, no-transform");
      response.setHeader("x-accel-buffering", "no");
    }
    response.write(`${JSON.stringify(event)}\n`);
  };
  try {
    const whole = await answer({
      text: (delta) => line({ type: "text", text: delta }),
      reset: () => line({ type: "reset" }),
    });
    line({ type: "done", ...whole });
  } catch (error) {
    if (!response.headersSent) throw error;
    // The status is gone already: the reason travels as the last line.
    const known = error instanceof HttpException ? error.getResponse() : undefined;
    const message = (known as { message?: string } | undefined)?.message;
    if (!known) new Logger("Assistant").error(error instanceof Error ? error.stack : error);
    line({ type: "error", message: message ?? "Something went wrong. Try again." });
  }
  response.end();
};
