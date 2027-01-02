import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AccountPage from "@/app/bookings/[hotelId]/[bookingId]/page";
import BookingsPage from "@/app/bookings/page";
import GuestsPage from "@/app/guests/page";
import { describeEntry, type Entry } from "@/modules/activity/describe";
import { Proposals } from "@/modules/activity/proposals";
import { booked } from "@/modules/hotels/desk";
import { Home as HomePage } from "@/modules/hotels/home";
import { set } from "./choose";
import { english, t } from "./english";
import { fakeApi } from "./server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
  usePathname: () => "/bookings",
  useParams: () => ({ hotelId: "h1", bookingId: "b1" }),
}));

const USER = { id: "1", name: "Jane", email: "jane@example.com", isAdmin: true };
const DESK = {
  name: "Hotel Mar",
  currency: "EUR",
  today: "2027-02-01",
  guests: [
    { id: "g1", name: "Ana Gil", email: "ana@example.com", phone: null, country: "Spain" },
    { id: "g2", name: "Leo", email: null, phone: null, country: null },
  ],
  rooms: [
    { id: "r1", number: "101", price: 90 },
    { id: "r2", number: "102", price: null },
  ],
  bookings: [
    {
      id: "b1",
      guestId: "g1",
      roomId: "r1",
      checkIn: "2027-03-01",
      checkOut: "2027-03-04",
      price: 80,
      status: "confirmed",
    },
    {
      id: "b2",
      guestId: "g2",
      roomId: "r1",
      checkIn: "2027-04-01",
      checkOut: "2027-04-02",
      price: null,
      status: "cancelled",
    },
  ],
};
const BASE = "/api/hotels/h1";

const open = async (Page: () => React.ReactNode, over: object = {}) => {
  const { me = USER, ...desk } = over as { me?: object };
  const sent = fakeApi({
    "GET /api/me": me,
    "GET /api/hotels": [{ id: "h1", name: "Hotel Mar" }],
    [`GET ${BASE}/desk`]: { ...DESK, ...desk },
  });
  render(<Page />);
  await screen.findByText("Hotel Mar");
  return sent;
};
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const last = (name: string) =>
  fireEvent.click(screen.getAllByRole("button", { name }).at(-1) as HTMLElement);
const fill = (label: string | RegExp, value: string) => set(screen.getByLabelText(label), value);
const called = (sent: { call: string; body: unknown }[], call: string, body?: unknown) =>
  waitFor(() => expect(sent).toContainEqual({ call, body }));

beforeEach(() => vi.clearAllMocks());

describe("guests", () => {
  it("adds, changes and removes a guest", async () => {
    const sent = await open(GuestsPage);
    const empty = { email: null, phone: null, country: null, document: null };
    click("Add guest");
    fill("Name", "Eva");
    last("Add guest");
    await called(sent, `POST ${BASE}/guests`, { name: "Eva", ...empty });
    click("Edit Leo");
    fill(/Phone/, "600");
    click("Save guest");
    await called(sent, `PATCH ${BASE}/guests/g2`, { name: "Leo", ...empty, phone: "600" });
    click("Remove Leo");
    click("Remove guest");
    await called(sent, `DELETE ${BASE}/guests/g2`, undefined);
  });
});

describe("bookings", () => {
  it("adds, changes and cancels a booking", async () => {
    const sent = await open(BookingsPage);
    expect(screen.getByText("€80.00")).toBeDefined();
    for (const action of ["Check in Leo", "Edit booking of Leo", "Cancel booking of Leo"]) {
      expect(screen.getByRole<HTMLButtonElement>("button", { name: action }).disabled).toBe(true);
    }
    const booking = { guestId: "g1", roomId: "r1" };
    click("Add booking");
    const price = () => screen.getByLabelText<HTMLInputElement>(/Price per night/).value;
    expect(price()).toBe("90");
    fill("Room", "r2");
    expect(price()).toBe("");
    fill("Room", "r1");
    fireEvent.click(screen.getByRole("button", { name: /1 night/ }));
    fireEvent.click(screen.getByRole("button", { name: /\b10 February 2027/ }));
    fireEvent.click(screen.getByRole("button", { name: /\b12 February 2027/ }));
    last("Add booking");
    const stay = { checkIn: "2027-02-10", checkOut: "2027-02-12", price: 90 };
    await called(sent, `POST ${BASE}/bookings`, { ...booking, ...stay });
    click("Edit booking of Ana Gil");
    expect(price()).toBe("80");
    fill(/Price per night/, "70");
    click("Save booking");
    const same = { checkIn: "2027-03-01", checkOut: "2027-03-04", price: 70 };
    await called(sent, `PATCH ${BASE}/bookings/b1`, { ...booking, ...same });
    click("Cancel booking of Ana Gil");
    click("Cancel booking");
    await called(sent, `POST ${BASE}/bookings/b1/cancel`, undefined);
  });

  it("says whether the guest got the confirmation", () => {
    expect(booked({ id: "b" }, t)).toBe("Booking added");
    expect(booked({ confirmation: { to: "ana@example.com", sent: true } }, t)).toContain(
      "sent to ana@example.com",
    );
    expect(booked({ confirmation: { to: "a@b.c", sent: false } }, t)).toContain(
      "could not be sent",
    );
  });

  it("asks for a room and a guest first", async () => {
    await open(BookingsPage, { guests: [], rooms: [], bookings: [] });
    expect(screen.getByText("Add a room and a guest first.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Add booking" })).toBeNull();
  });
});

const ACCOUNT = {
  canManage: true,
  today: "2027-03-04",
  name: "Hotel Mar",
  currency: "EUR",
  guest: "Ana Gil",
  room: "101",
  checkIn: "2027-03-01",
  checkOut: "2027-03-04",
  price: 80,
  status: "checked_in",
  nights: 3,
  charges: [{ id: "c1", description: "Parking", amount: 10 }],
  payments: [{ id: "p1", method: "cash", amount: 50, reference: null }],
  total: 250,
  paid: 50,
  balance: 200,
};
const openAccount = async (over: object = {}) => {
  const sent = fakeApi({
    "GET /api/me": USER,
    [`GET ${BASE}/bookings/b1/account`]: { ...ACCOUNT, ...over },
  });
  render(<AccountPage />);
  await screen.findByRole("navigation", { name: "Breadcrumb" });
  return sent;
};

describe("check-in and check-out", () => {
  it("checks in from the table, asking for the document", async () => {
    const sent = await open(BookingsPage, { today: "2027-03-01" });
    click("Check in Ana Gil");
    for (const label of ["Name", "Email", "Phone", "Country", "Passport or ID"]) {
      expect(screen.getByLabelText<HTMLInputElement>(label).required).toBe(true);
    }
    fill("Phone", "600000000");
    fill("Passport or ID", "X123");
    click("Check in");
    await called(sent, `POST ${BASE}/bookings/b1/check-in`, {
      name: "Ana Gil",
      email: "ana@example.com",
      phone: "600000000",
      country: "Spain",
      document: "X123",
    });
  });

  it("adds and removes lines, and waits for the account to be settled", async () => {
    const sent = await openAccount();
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Check out" });
    expect(button.disabled).toBe(true);
    click("Add charge");
    fill("Description", "Breakfast");
    fill(/Amount/, "12.5");
    last("Add charge");
    await called(sent, `POST ${BASE}/bookings/b1/charges`, {
      description: "Breakfast",
      amount: 12.5,
    });
    click("Add payment");
    expect(screen.getByLabelText<HTMLInputElement>(/Amount/).value).toBe("200");
    last("Add payment");
    await called(sent, `POST ${BASE}/bookings/b1/payments`, {
      method: "cash",
      reference: null,
      amount: 200,
    });
    click("Add payment");
    const ticket = () => screen.getByLabelText<HTMLInputElement>(/number/);
    expect(ticket().required).toBe(false);
    fill("Paid with", "card");
    expect(ticket().required).toBe(true);
    fill("Ticket number", "TPV-7");
    last("Add payment");
    await called(sent, `POST ${BASE}/bookings/b1/payments`, {
      method: "card",
      reference: "TPV-7",
      amount: 200,
    });
    click("Remove Parking");
    click("Remove");
    await called(sent, `DELETE ${BASE}/bookings/b1/charges/c1`, undefined);
    click("Remove payment of €50.00");
    click("Remove");
    await called(sent, `DELETE ${BASE}/bookings/b1/payments/p1`, undefined);
  });

  it("checks out a settled account, and then only shows it", async () => {
    const sent = await openAccount({ balance: 0, paid: 250 });
    click("Check out");
    last("Check out");
    await called(sent, `POST ${BASE}/bookings/b1/check-out`, undefined);
  });

  it("shows the way back", async () => {
    await openAccount();
    const trail = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect([...trail.querySelectorAll("a")].map((link) => link.getAttribute("href"))).toEqual([
      "/bookings",
    ]);
    expect(trail.textContent).toContain("Ana Gil, room 101");
  });

  it("ends a stay early and gives back what was paid over", async () => {
    const sent = await openAccount({ today: "2027-03-02", balance: -30 });
    click("Leaving early");
    click("End stay today");
    await called(sent, `POST ${BASE}/bookings/b1/leave-today`, undefined);
    click("Record refund");
    expect(screen.getByLabelText<HTMLInputElement>(/Amount/).value).toBe("30");
    last("Record refund");
    await called(sent, `POST ${BASE}/bookings/b1/payments`, {
      method: "cash",
      reference: null,
      amount: -30,
    });
  });

  it("extends the stay of someone in the house", async () => {
    const sent = await openAccount();
    click("Extend stay");
    fill("New check-out", "2027-03-09");
    last("Extend stay");
    await called(sent, `POST ${BASE}/bookings/b1/extend`, { checkOut: "2027-03-09" });
    click("Undo check-in");
    last("Undo check-in");
    await called(sent, `POST ${BASE}/bookings/b1/undo`, undefined);
  });

  it("marks a no-show, and leaves taking it back to a manager", async () => {
    const sent = await openAccount({ status: "confirmed", canManage: false });
    click("Mark as no-show");
    last("Mark as no-show");
    await called(sent, `POST ${BASE}/bookings/b1/no-show`, undefined);
    expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();
  });

  it("leaves refunds and taking lines off to a manager", async () => {
    await openAccount({ canManage: false, balance: -30 });
    expect(screen.queryByRole("button", { name: "Remove Parking" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Record refund" })).toBeNull();
    expect(screen.getByText("A manager records the money given back.")).toBeDefined();
  });

  it("is read only after check-out", async () => {
    await openAccount({ status: "checked_out", balance: 0 });
    expect(screen.queryByRole("button", { name: "Add charge" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove Parking" })).toBeNull();
    expect(screen.getAllByText("Checked out").length).toBeGreaterThan(0);
  });
});

describe("what was done and proposed at the desk", () => {
  it("is told in words", () => {
    const detail = { item: "room 101", hotel: "Hotel Mar" };
    for (const action of [
      "guest.created",
      "guest.updated",
      "guest.removed",
      "booking.created",
      "booking.updated",
      "booking.cancelled",
      "records.added",
      "booking.checkedIn",
      "booking.checkedOut",
      "charge.added",
      "charge.removed",
      "payment.added",
      "payment.removed",
      "booking.shortened",
      "booking.moved",
      "refund.added",
    ]) {
      const { container, unmount } = render(
        <p>{describeEntry({ action, detail } as unknown as Entry, english)}</p>,
      );
      expect(container.textContent).toContain("Hotel Mar");
      unmount();
    }
  });

  it("shows the records waiting to be added", () => {
    const payload = { hotel: "Hotel Mar", summary: "1 rooms (101)" };
    render(
      <Proposals
        proposals={[{ id: "a", clientName: "Claude", kind: "add_records", payload }]}
        currentName="Jane"
        onDecide={() => {}}
      />,
    );
    expect(screen.getByText("1 rooms (101)")).toBeDefined();
  });
});

describe("the dashboard", () => {
  it("counts the day and lets the desk check an arrival in", async () => {
    await open(HomePage, {
      me: { ...USER, isAdmin: false },
      today: "2027-03-01",
    });
    const figure = (name: string) => screen.getByRole("region", { name }).textContent;
    expect(figure("Occupancy tonight")).toContain("%");
    expect(figure("Arrivals today")).toContain("than yesterday");
    expect(figure("Waiting to check in")).toBe("Waiting to check in1");
    click("Check in Ana Gil");
    expect(screen.getByLabelText("Passport or ID")).toBeDefined();
  });

  it("shows who should already have left", async () => {
    await open(HomePage, {
      me: { ...USER, isAdmin: false },
      today: "2027-03-09",
      bookings: [{ ...DESK.bookings[0], status: "checked_in" }],
    });
    expect(screen.getByText("Overdue")).toBeDefined();
    expect(screen.getByRole("link", { name: "Account of Ana Gil" })).toBeDefined();
  });
});
