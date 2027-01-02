// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { themeOf } from "@/lib/theme";
import { AppearancePanel } from "@/modules/platform/appearancePanel";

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
});
