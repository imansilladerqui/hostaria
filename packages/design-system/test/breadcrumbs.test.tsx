// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Breadcrumbs } from "../src/breadcrumbs.js";

afterEach(cleanup);

describe("Breadcrumbs", () => {
  it("links every level above and marks the screen itself", () => {
    render(<Breadcrumbs items={[{ label: "Hotels", href: "/hotels" }, { label: "Hotel Mar" }]} />);
    expect(screen.getByRole("link", { name: "Hotels" }).getAttribute("href")).toBe("/hotels");
    expect(screen.getByText("Hotel Mar").getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("link", { name: "Hotel Mar" })).toBeNull();
  });
});
