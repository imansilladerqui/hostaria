// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiStream } from "@/lib/api";

afterEach(() => vi.unstubAllGlobals());

/** The server answering in pieces that cut lines anywhere. */
const pieces = (...chunks: string[]) =>
  vi.stubGlobal("fetch", async () => {
    const body = new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
        controller.close();
      },
    });
    return new Response(body, { headers: { "content-type": "application/x-ndjson" } });
  });

const ask = (heard: string[] = []) => apiStream("x", {}, (soFar) => heard.push(soFar));

describe("an answer read as it arrives", () => {
  it("gives the text so far, starts again on reset, and ends with the result", async () => {
    pieces(
      '{"type":"text","text":"Let me "}\n{"type":"te',
      'xt","text":"look "}\n{"type":"reset"}\n{"type":"text","text":"Nobody "}\n',
      '{"type":"done","answer":"Nobody."}\n',
    );
    const heard: string[] = [];
    expect(await ask(heard)).toMatchObject({ answer: "Nobody." });
    expect(heard).toEqual(["Let me ", "Let me look ", "", "Nobody "]);
  });

  it("fails with the reason sent, or when it is cut off", async () => {
    pieces('{"type":"error","message":"No luck"}\n');
    await expect(ask()).rejects.toThrow("No luck");
    pieces('{"type":"text","text":"Half "}\n');
    await expect(ask()).rejects.toThrow("cut off");
  });
});
