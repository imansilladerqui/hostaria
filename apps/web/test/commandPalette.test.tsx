// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "@/lib/commandPalette";
import { useGuestSearch } from "@/lib/guestSearch";
import { fakeApi } from "./server";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  push.mockClear();
});

const Sought = () => <p data-testid="sought">{useGuestSearch()}</p>;
const links = [
  { href: "/planning", label: "Planning", icon: "planning" as const },
  { href: "/guests", label: "Guests", icon: "guests" as const },
];
const open = () => {
  render(
    <>
      <Sought />
      <CommandPalette links={links} hotelId="h1" />
    </>,
  );
  fireEvent.keyDown(window, { key: "k", metaKey: true });
  return screen.getByRole("combobox", { hidden: true });
};
const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });

describe("the palette", () => {
  it("jumps to a screen with the keyboard", () => {
    fakeApi({});
    const box = open();
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/guests");
    expect(screen.queryByRole("combobox", { hidden: true })).toBeNull();
  });

  it("finds a guest, without their name in the address", async () => {
    fakeApi({ "GET /api/hotels/h1/desk": { guests: [{ id: "g1", name: "Ana Gil" }] } });
    const box = open();
    type(box, "ana");
    fireEvent.click(await screen.findByText("Ana Gil"));
    expect(push).toHaveBeenCalledWith("/guests");
    expect(screen.getByTestId("sought").textContent).toBe("Ana Gil");
  });

  it("says when nothing matches", () => {
    fakeApi({});
    type(open(), "zzz");
    expect(screen.getByText("Nothing matches.")).toBeDefined();
  });
});
