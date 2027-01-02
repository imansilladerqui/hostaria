// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import HostariaPage from "@/app/hostaria/page";
import { fakeApi } from "./server";

vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  usePathname: () => "/hostaria",
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const routes = (ready: boolean) => ({
  "GET /api/me": { id: "u1", email: "rui@example.com", name: "Rui Paz" },
  "GET /api/hotels": [{ id: "h1", name: "Hotel Mar", role: "reception" }],
  "GET /api/hotels/h1/assistant": {
    name: "Hotel Mar",
    ready,
    conversations: [{ id: "c1", title: "Earlier question" }],
  },
  "GET /api/proposals": [],
  "GET /api/hotels/h1/assistant/conversations/c1": [
    { role: "user", content: "Earlier question" },
    { role: "assistant", content: "Earlier answer" },
  ],
});

const question = () => screen.findByRole("textbox", { name: "Your question" });

describe("assistant screen", () => {
  it("says when no model is connected", async () => {
    fakeApi(routes(false));
    render(<HostariaPage />);
    expect(await screen.findByText(/not connected to a model yet/)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("asks, shows the answer and goes on in the same conversation", async () => {
    const sent = fakeApi({
      ...routes(true),
      "POST /api/hotels/h1/assistant/messages": {
        conversationId: "c2",
        answer: "Ana Gil arrives today.",
      },
    });
    render(<HostariaPage />);
    fireEvent.change(await question(), { target: { value: "Who arrives?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Ana Gil arrives today.")).toBeTruthy();

    fireEvent.change(await question(), { target: { value: "Which room?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(sent.at(-1)?.body).toEqual({ text: "Which room?", conversationId: "c2" }),
    );
  });

  it("gives the question back when it could not be answered", async () => {
    fakeApi({
      ...routes(true),
      "POST /api/hotels/h1/assistant/messages": Response.json(
        { message: "Too many questions in a row. Try again later." },
        { status: 429 },
      ),
    });
    render(<HostariaPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Who arrives today?" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Too many questions");
    expect(((await question()) as HTMLInputElement).value).toBe("Who arrives today?");
  });

  it("opens an earlier conversation, starts a new one and deletes it", async () => {
    const sent = fakeApi(routes(true));
    render(<HostariaPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Earlier question" }));
    expect(await screen.findByText("Earlier answer")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "New conversation" }));
    expect(screen.queryByText("Earlier answer")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Delete Earlier question" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete conversation" }));
    await waitFor(() => expect(sent.some((each) => each.call.startsWith("DELETE "))).toBe(true));
  });

  it("shows what waits for a person in this hotel, and confirms it", async () => {
    const proposal = (id: string, hotelId: string, kind: string, guest: string) => ({
      id,
      clientName: "hostar.ia",
      kind,
      payload: { hotelId, hotel: "Hotel Mar", guest, room: "101" },
    });
    const sent = fakeApi({
      ...routes(true),
      "GET /api/proposals": [
        proposal("p1", "h1", "check_in_guest", "Ana Gil"),
        proposal("p2", "h1", "send_checkin_link", "Rui Paz"),
        proposal("p3", "other", "check_in_guest", "Someone else"),
      ],
    });
    render(<HostariaPage />);
    expect(await screen.findByText("Check in Ana Gil at Hotel Mar")).toBeTruthy();
    expect(screen.getByText("Email the online check-in link to Rui Paz")).toBeTruthy();
    expect(screen.queryByText(/Someone else/)).toBeNull();

    const [confirm] = screen.getAllByRole("button", { name: "Confirm change" });
    fireEvent.click(confirm as HTMLElement);
    await waitFor(() =>
      expect(sent.map((each) => each.call)).toContain("POST /api/proposals/p1/confirm"),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Discard" })[1] as HTMLElement);
    await waitFor(() =>
      expect(sent.map((each) => each.call)).toContain("POST /api/proposals/p2/reject"),
    );
  });
});

describe("a booking asked for in the chat", () => {
  const desk = {
    name: "Hotel Mar",
    currency: "EUR",
    today: "2027-01-02",
    guests: [{ id: "g1", name: "Ana Gil", email: null }],
    rooms: [
      { id: "r1", number: "101", floor: null, category: "Double", price: 80 },
      { id: "r2", number: "102", floor: null, category: "Double", price: 90 },
    ],
    bookings: [
      {
        id: "b1",
        guestId: "g1",
        roomId: "r1",
        checkIn: "2027-01-02",
        checkOut: "2027-01-05",
        status: "confirmed",
      },
    ],
  };
  const open = async (form: object, extra = {}) => {
    const sent = fakeApi({
      ...routes(true),
      "POST /api/hotels/h1/assistant/messages": {
        conversationId: "c2",
        answer: "Below.",
        form: { kind: "booking", ...form },
      },
      "GET /api/hotels/h1/desk": desk,
      "POST /api/hotels/h1/guests": { id: "g2" },
      "POST /api/hotels/h1/bookings": { id: "b2" },
      ...extra,
    });
    render(<HostariaPage />);
    fireEvent.change(await question(), { target: { value: "Book a room" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByRole("button", { name: "Add booking" });
    return sent;
  };

  it("arrives filled in, with a free room, and only the person adds it", async () => {
    const sent = await open({ guest: "Carlos Saporiti" });
    expect(screen.getByLabelText("Name")).toHaveProperty("value", "Carlos Saporiti");
    expect(screen.getByRole("combobox", { name: "Room" }).textContent).toContain("102");
    expect(sent.map((each) => each.call)).not.toContain("POST /api/hotels/h1/bookings");

    fireEvent.submit(screen.getByRole("button", { name: "Add booking" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Add booking" })).toBeNull());
    expect(sent.find((each) => each.call === "POST /api/hotels/h1/bookings")?.body).toMatchObject({
      guestId: "g2",
      roomId: "r2",
      checkIn: "2027-01-02",
      checkOut: "2027-01-03",
      price: 90,
    });
  });

  it("is filled from later messages, keeping what was typed", async () => {
    const sent = await open({ guest: "Carlos Saporiti" });
    fireEvent.change(screen.getByLabelText("Email, optional"), {
      target: { value: "carlos@example.com" },
    });
    fireEvent.change(await question(), { target: { value: "His phone is 600000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(sent.at(-1)?.body).toMatchObject({ form: { kind: "booking" } }));
    // The scripted answer brings the name again: what was typed by hand stays.
    await waitFor(() =>
      expect(screen.getByLabelText("Email, optional")).toHaveProperty(
        "value",
        "carlos@example.com",
      ),
    );
    expect(screen.getByLabelText("Name")).toHaveProperty("value", "Carlos Saporiti");
  });

  it("knows who is already a guest, and can be discarded", async () => {
    await open({ guest: "ana gil", room: "101" });
    expect(screen.getByRole("combobox", { name: "Guest" }).textContent).toContain("Ana Gil");
    expect(screen.queryByLabelText("Name")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByRole("button", { name: "Add booking" })).toBeNull();
  });

  it("does not add the guest twice when the room was taken", async () => {
    const sent = await open(
      { guest: "Carlos Saporiti" },
      {
        "POST /api/hotels/h1/bookings": Response.json(
          { message: "That room is already booked on those nights" },
          { status: 409 },
        ),
      },
    );
    for (const times of [1, 2]) {
      fireEvent.submit(screen.getByRole("button", { name: "Add booking" }));
      await waitFor(() =>
        expect(sent.filter((each) => each.call.endsWith("h1/bookings"))).toHaveLength(times),
      );
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Add booking" })).toHaveProperty(
          "disabled",
          false,
        ),
      );
    }
    expect(sent.filter((each) => each.call.endsWith("h1/guests"))).toHaveLength(1);
  });
});

describe("a check-in asked for in the chat", () => {
  it("arrives with what is on record and what was said, and only the person does it", async () => {
    const sent = fakeApi({
      ...routes(true),
      "POST /api/hotels/h1/assistant/messages": {
        conversationId: "c2",
        answer: "Below.",
        form: { kind: "checkIn", bookingId: "b1", document: "AB1234567" },
      },
      "GET /api/hotels/h1/desk": {
        name: "Hotel Mar",
        currency: "EUR",
        today: "2027-01-02",
        guests: [
          {
            id: "g1",
            name: "Ana Gil",
            email: "ana@example.com",
            phone: "600000000",
            country: "Spain",
            document: null,
          },
        ],
        rooms: [{ id: "r1", number: "101", floor: null, category: "Double", price: 80 }],
        bookings: [
          {
            id: "b1",
            guestId: "g1",
            roomId: "r1",
            checkIn: "2027-01-02",
            checkOut: "2027-01-05",
            status: "confirmed",
          },
        ],
      },
      "POST /api/hotels/h1/bookings/b1/check-in": {},
    });
    render(<HostariaPage />);
    fireEvent.change(await question(), { target: { value: "Check Ana in" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByLabelText("Passport or ID")).toHaveProperty("value", "AB1234567");
    expect(screen.getByLabelText("Phone")).toHaveProperty("value", "600000000");
    expect(sent.map((each) => each.call)).not.toContain("POST /api/hotels/h1/bookings/b1/check-in");

    fireEvent.submit(screen.getByRole("button", { name: "Check in" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Check in" })).toBeNull());
    expect(sent.find((each) => each.call.endsWith("b1/check-in"))?.body).toMatchObject({
      name: "Ana Gil",
      document: "AB1234567",
    });
  });
});
