// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlanningPage from "@/app/planning/page";
import { fits, floorOf, roomOnDay } from "@/modules/hotels/building";
import type { Booking, Desk } from "@/modules/hotels/desk";
import { set } from "./choose";
import { fakeApi } from "./server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
  useParams: () => ({}),
  usePathname: () => "/planning",
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const room = (id: string, number: string) => ({
  id,
  number,
  floor: null,
  category: "Double",
  price: 90,
});
const stay = (id: string, roomId: string, from: string, to: string, status: Booking["status"]) => ({
  id,
  guestId: "g1",
  roomId,
  checkIn: `2027-03-${from}`,
  checkOut: `2027-03-${to}`,
  price: 90,
  status,
});
const guest = {
  id: "g1",
  name: "Ana Gil",
  email: null,
  phone: null,
  country: null,
  document: null,
};
const DESK: Desk = {
  name: "Hotel Mar",
  currency: "EUR",
  today: "2027-03-02",
  guests: [guest],
  rooms: [room("r1", "101"), room("r2", "102"), room("r3", "201"), room("r4", "Attic")],
  bookings: [stay("b1", "r1", "02", "04", "confirmed"), stay("b2", "r2", "01", "02", "checked_in")],
};

const HOTEL = { id: "h1", name: "Hotel Mar" };
const open = async (hotels = [HOTEL]) => {
  const sent = fakeApi({
    "GET /api/me": { id: "u1", email: "jane@example.com", name: "Jane" },
    "GET /api/hotels": hotels,
    "GET /api/hotels/h1/desk": DESK,
    "GET /api/hotels/h2/desk": { ...DESK, name: "Hotel Sol" },
  });
  render(<PlanningPage />);
  await screen.findByRole("heading", { name: "Planning" });
  return sent;
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("the building", () => {
  it("says what happens in each room", () => {
    expect(roomOnDay("r1", "2027-03-02", DESK).kind).toBe("arrive");
    expect(roomOnDay("r1", "2027-03-03", DESK).kind).toBe("stay");
    expect(roomOnDay("r2", "2027-03-02", DESK).kind).toBe("leave");
    expect(roomOnDay("r3", "2027-03-02", DESK).kind).toBe("free");
    // Still in the house a day after they should have left.
    expect(roomOnDay("r2", "2027-03-03", { ...DESK, today: "2027-03-03" }).kind).toBe("leave");
    expect(DESK.rooms.map(floorOf)).toEqual([1, 1, 2, null]);
    const first = DESK.bookings[0] as Booking;
    expect(["r1", "r3"].map((id) => fits(id, first, DESK))).toEqual([false, true]);
  });

  it("shows the rooms by floor, the day's figures and a room's stays", async () => {
    await open();
    expect(screen.getByRole("region", { name: "Floor 1" })).toBeDefined();
    click("Room 101, Double, Arrives, Ana Gil");
    expect(screen.getByRole("heading", { name: "Room 101" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Account of Ana Gil" }).getAttribute("href")).toBe(
      "/bookings/h1/b1",
    );
    click("Close");
    for (const name of ["Taken", "Free", "All", "Week after", "Week before", "Today"]) click(name);
  });

  it("chooses the hotel when there are several, and says when there is none", async () => {
    const sent = await open([HOTEL, { id: "h2", name: "Hotel Sol" }]);
    set(screen.getByLabelText("Hotel"), "h2");
    await waitFor(() =>
      expect(sent).toContainEqual({ call: "GET /api/hotels/h2/desk", body: undefined }),
    );
    expect(window.localStorage.getItem("hotel")).toBe("h2");
    window.localStorage.clear();
    cleanup();
    await open([]);
    expect(screen.getByRole("heading", { name: "No hotel yet" })).toBeDefined();
  });

  it("moves a stay to a free room", async () => {
    const sent = await open();
    click("Room 101, Double, Arrives, Ana Gil");
    click("Change room");
    click("Keep the room");
    click("Change room");
    click("Room 201, Double, can move here");
    await waitFor(() =>
      expect(sent).toContainEqual({
        call: "POST /api/hotels/h1/bookings/b1/move",
        body: { roomId: "r3" },
      }),
    );
  });

  it("books a free room and checks a guest in from it", async () => {
    await open();
    click("Room 201, Double, Free");
    click("New booking here");
    expect(screen.getByLabelText("Room").textContent).toBe("201");
    cleanup();
    await open();
    click("Room 101, Double, Arrives, Ana Gil");
    click("Check in Ana Gil");
    expect(screen.getByLabelText<HTMLInputElement>("Passport or ID").required).toBe(true);
  });
});
