// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Typed } from "@/lib/typed";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a typed answer", () => {
  const text = "Two guests arrive today.";

  it("is read whole at once and ends written out", async () => {
    render(<Typed text={text} />);
    expect(screen.getByText(text).className).toBe("sr-only");
    await waitFor(() => expect(screen.getByText(text).className).toBe(""));
  });

  it("is simply there for whoever asked for less motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { container } = render(<Typed text={text} />);
    expect(container.innerHTML).toBe(text);
  });
});
