// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { type Trace, tokensOf, toolsOf } from "@/modules/assistant/trace";
import { TraceSteps } from "@/modules/assistant/traceSteps";

afterEach(cleanup);

const tokens = { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 };
const trace: Trace = {
  id: "1",
  createdAt: "2027-01-02T10:00:00Z",
  source: "guest",
  hotel: "Hotel Mar",
  person: null,
  model: null,
  outcome: "failed",
  ms: 1500,
  steps: [
    { kind: "model", ms: 900, stop: "error", ...tokens },
    { kind: "tool", name: "find_bookings", ms: 100, failed: true },
    { kind: "tool", name: "find_free_rooms", ms: 100, failed: false },
    { kind: "model", ms: 400, stop: "end", ...tokens },
  ],
};

describe("a trace on screen", () => {
  it("adds up its tokens and names its tools", () => {
    expect(tokensOf(trace)).toBe(20);
    expect(toolsOf(trace)).toBe("find_bookings, find_free_rooms");
    expect(toolsOf({ ...trace, steps: [] })).toBe("None");
  });

  it("lists every step and marks the ones that failed", () => {
    render(<TraceSteps trace={trace} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getAllByText("Failed")).toHaveLength(2);
    expect(screen.getByText(/No model answered\. 1\.5 s/)).toBeDefined();
  });
});
