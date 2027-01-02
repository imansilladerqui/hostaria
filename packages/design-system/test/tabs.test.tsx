// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Tabs } from "../src/index.js";

afterEach(cleanup);

describe("Tabs", () => {
  it("marks the screen you are on", () => {
    const tabs = [
      { href: "/a", label: "Overview" },
      { href: "/b", label: "Rooms" },
    ];
    render(<Tabs label="Hotel" currentPath="/b" tabs={tabs} />);
    expect(screen.getByRole("link", { name: "Rooms" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Overview" }).getAttribute("aria-current")).toBeNull();
  });
});
