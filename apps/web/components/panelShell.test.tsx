import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { MENU_COOKIE } from "@/lib/menuCookie";
import { PanelShell } from "./panelShell";

vi.mock("./sidebar", () => ({
  Sidebar: ({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) => (
    <button type="button" aria-expanded={!collapsed} onClick={onToggle}>
      menú
    </button>
  ),
}));

beforeEach(() => {
  cleanup();
  // biome-ignore lint/suspicious/noDocumentCookie: así se limpia en jsdom.
  document.cookie = `${MENU_COOKIE}=; path=/; max-age=0`;
});

it("pliega y despliega el menú, y lo recuerda", () => {
  render(<PanelShell initialCollapsed={false}>pantalla</PanelShell>);
  const button = screen.getByRole("button");
  fireEvent.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(document.cookie).toContain(`${MENU_COOKIE}=collapsed`);
  fireEvent.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(document.cookie).toContain(`${MENU_COOKIE}=open`);
});

it("si estaba plegado, se pinta plegado desde el principio", () => {
  render(<PanelShell initialCollapsed>pantalla</PanelShell>);
  expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("false");
});
