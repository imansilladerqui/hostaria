// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Shell } from "@/lib/shell";
import { fakeApi } from "./server";

vi.mock("next/navigation", () => ({ usePathname: () => "/planning" }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const user = { id: "u1", name: "Jane Doe", email: "jane@example.com" };
const menu = () =>
  render(
    <Shell user={user as never} title="Planning">
      here
    </Shell>,
  );

describe("the menu", () => {
  it.each([
    [false, 1],
    [true, 0],
  ])("with the AI off: %s, offers hostar.ia %i times", async (off, times) => {
    const sent = fakeApi({
      "GET /api/hotels": [{ id: "h1", name: "Hotel Sol", role: "reception" }],
      "GET /api/hotels/h1/assistant/status": { off },
    });
    menu();
    await waitFor(() =>
      expect(sent.map((each) => each.call)).toContain("GET /api/hotels/h1/assistant/status"),
    );
    await waitFor(() =>
      expect(screen.queryAllByRole("link", { name: "hostar.ia" })).toHaveLength(times),
    );
    expect(screen.getByRole("link", { name: "Planning" })).toBeDefined();
  });
});
