// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { themeOf } from "@/lib/theme";
import { AppearancePanel } from "@/modules/platform/appearancePanel";

const { refresh, api } = vi.hoisted(() => ({
  refresh: vi.fn(),
  api: vi.fn(async () => undefined),
}));
vi.mock("@/lib/api", async (original) => ({ ...(await original<object>()), api }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

afterEach(cleanup);

describe("the theme", () => {
  it("is light unless dark was chosen", () => {
    expect([themeOf(undefined), themeOf("blue"), themeOf("dark")]).toEqual([
      "light",
      "light",
      "dark",
    ]);
  });

  it("changes the page at once and is kept for the next one", () => {
    render(<AppearancePanel />);
    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.cookie).toContain("theme=dark");
    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("saves the language in the account, and the server then renders it", async () => {
    render(<AppearancePanel />);
    fireEvent.click(screen.getByRole("button", { name: "Español" }));
    expect(document.cookie).toContain("lang=es");
    expect(api).toHaveBeenCalledWith("me/look", "PATCH", { language: "es" });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});
