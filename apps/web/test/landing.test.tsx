// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import HomePage, { generateMetadata } from "@/app/page";
import { Home } from "@/modules/hotels/home";
import { Landing } from "@/modules/landing/landing";

let session = false;
vi.mock("next/headers", () => ({
  cookies: async () => ({ has: () => session, get: () => undefined }),
  headers: async () => new Headers(),
}));

afterEach(() => {
  cleanup();
  session = false;
});

describe("the front door", () => {
  it("shows the product to a visitor and their own day to who is signed in", async () => {
    expect((await HomePage()).type).toBe(Landing);
    expect((await generateMetadata()).alternates?.canonical).toBe("/");
    session = true;
    expect((await HomePage()).type).toBe(Home);
    expect(await generateMetadata()).toEqual({});
  });

  it("lets a visitor try a room and a proposal", () => {
    render(<Landing />);
    expect(screen.getAllByRole("link", { name: "Sign in" })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /Room 101/ }));
    expect(screen.getByText(/Room 101: Leaves today/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Discard/ }));
    expect(screen.getByRole("status").textContent).toContain("Nothing changed");
    fireEvent.click(screen.getByRole("button", { name: "Show the proposal again" }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm/ }));
    expect(screen.getByRole("status").textContent).toContain("Confirmed");
  });
});
