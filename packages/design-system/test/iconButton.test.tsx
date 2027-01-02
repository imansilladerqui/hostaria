// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IconButton } from "../src/iconButton.js";

afterEach(cleanup);

describe("IconButton", () => {
  it("is a button named after what it does", () => {
    const click = vi.fn();
    render(<IconButton label="Remove Ana" icon="remove" tone="danger" onClick={click} />);
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Remove Ana" });
    expect(button.type).toBe("button");
    fireEvent.click(button);
    expect(click).toHaveBeenCalled();
  });

  it("can be a link", () => {
    render(<IconButton as="a" href="/hotels/1" label="Open Mar" icon="open" />);
    const link = screen.getByRole("link", { name: "Open Mar" });
    expect(link.getAttribute("href")).toBe("/hotels/1");
    expect(link.getAttribute("type")).toBeNull();
  });
});
