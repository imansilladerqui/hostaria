// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Loading } from "../src/index.js";

afterEach(cleanup);

describe("Loading", () => {
  it("is announced, with its shapes as decoration only", () => {
    const { container } = render(<Loading />);
    expect(screen.getByRole("status").contains(screen.getByText("Loading…"))).toBe(true);
    expect(container.querySelectorAll("[aria-hidden='true']").length).toBeGreaterThan(3);
  });

  it("says why it failed instead", () => {
    render(<Loading error="No connection" />);
    expect(screen.getByRole("status").textContent).toBe("No connection");
  });
});
