// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AppShell } from "../src/index.js";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const shell = () => (
  <AppShell
    links={[{ href: "/planning", label: "Planning", icon: "planning" }]}
    currentPath="/planning"
    userName="Jane Doe"
    userHref="/account"
    onSignOut={() => {}}
    title="Planning"
  >
    Content
  </AppShell>
);

describe("app shell", () => {
  it("folds the menu, keeps every name and remembers it on the next screen", () => {
    render(shell());
    fireEvent.click(screen.getByRole("button", { name: "Collapse menu" }));
    // Only the icon is seen; screen readers and the tooltip still say which.
    const link = screen.getByRole("link", { name: "Planning" });
    expect(link.getAttribute("title")).toBe("Planning");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();

    cleanup();
    render(shell());
    const expand = screen.getByRole("button", { name: "Expand menu" });
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(expand);
    expect(screen.getByRole("link", { name: "Planning" }).getAttribute("title")).toBeNull();
  });
});
