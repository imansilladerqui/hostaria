// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ArrivalsPage from "@/app/arrivals/page";
import FindPage from "@/app/checkin/find/page";
import CheckinPage from "@/app/checkin/page";
import { Registration } from "@/modules/checkin/registration";
import { fakeApi } from "./server";

vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  usePathname: () => "/arrivals",
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = "";
});

const STAY = {
  hotel: {
    name: "Hotel Mar",
    city: "Sitges",
    color: "#0f766e",
    logo: "data:image/png;base64,aGk=",
  },
  code: "AB12CD34",
  qr: null,
  guest: { name: "Ana Gil", email: "ana@example.com" },
  checkIn: "2027-03-02",
  checkOut: "2027-03-04",
  category: "Double",
  roomChoice: true,
  room: { id: "r1", number: "101" },
  submitted: false,
  arrivalTime: null,
  travellers: [],
};
const PERSON = {
  id: "t1",
  firstName: "Ana",
  lastName: "Gil",
  secondLastName: null,
  sex: "female",
  birthDate: "1990-05-04",
  nationality: "Spain",
  documentType: "dni",
  address: "Calle Mayor 1",
  city: "Madrid",
  postcode: "28001",
  country: "Spain",
  phone: "600000000",
  email: "ana@example.com",
  kinship: null,
};
const SAVED = { ...PERSON, documentEnding: "78Z", hasSupport: true };
const ROOMS = {
  current: "r1",
  rooms: [
    { id: "r1", number: "101", floor: null },
    { id: "r2", number: "201", floor: 2 },
  ],
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("the guest's check-in", () => {
  it("takes the details of everyone in the room, with the token in a header", async () => {
    window.location.hash = "secret-token";
    const sent = fakeApi({ "GET /api/checkin/stay": STAY });
    render(<CheckinPage />);
    await screen.findByRole("heading", { name: "Hotel Mar" });
    expect(screen.getByLabelText("First name")).toHaveProperty("value", "Ana");
    click("Add another traveller");
    expect(screen.getByRole("heading", { name: "Traveller 2" })).toBeDefined();
    click("Remove");
    fireEvent.submit(screen.getByRole("button", { name: "Complete check-in" }));
    await waitFor(() => expect(sent.map((each) => each.call)).toContain("PUT /api/checkin/stay"));
    expect(sent.find((each) => each.call === "PUT /api/checkin/stay")?.body).toMatchObject({
      arrivalTime: null,
      travellers: [{ firstName: "Ana", lastName: "Gil", documentType: "dni" }],
    });
  });

  it("can be done talking, and only the guest sends what was prepared", async () => {
    window.location.hash = "secret-token";
    const draft = {
      travellers: [{ ...PERSON, documentNumber: "12345678Z", documentSupport: "ABC123456" }],
      arrivalTime: "18:00",
    };
    const sent = fakeApi({
      "GET /api/checkin/stay": { ...STAY, chat: true },
      "POST /api/checkin/chat": { answer: "Check them below.", draft },
    });
    render(<CheckinPage />);
    const message = await screen.findByLabelText("Your message");
    fireEvent.change(message, { target: { value: "I am Ana Gil" } });
    fireEvent.keyDown(message, { key: "Enter" });
    await screen.findByRole("heading", { name: "Check your details" });
    expect(screen.getByText("DNI 12345678Z ABC123456")).toBeDefined();
    expect(sent.map((each) => each.call)).not.toContain("PUT /api/checkin/stay");

    // The first button with that name is the chat's; the form's own is hidden.
    fireEvent.click(screen.getAllByRole("button", { name: "Complete check-in" })[0] as Element);
    await waitFor(() => expect(sent.map((each) => each.call)).toContain("PUT /api/checkin/stay"));
    expect(sent.find((each) => each.call === "PUT /api/checkin/stay")?.body).toEqual(draft);
  });

  it("once done, offers the rooms that can be theirs", async () => {
    window.location.hash = "secret-token";
    const sent = fakeApi({
      "GET /api/checkin/stay": {
        ...STAY,
        submitted: true,
        travellers: [SAVED],
        qr: "data:image/svg+xml;base64,aGk=",
      },
      "GET /api/checkin/rooms": ROOMS,
    });
    render(<CheckinPage />);
    await screen.findByRole("heading", { name: "Choose your room" });
    expect(screen.getByRole("img", { name: "QR code of your check-in" })).toBeDefined();
    click(/101/);
    click(/201/);
    await waitFor(() => expect(sent.map((each) => each.call)).toContain("PUT /api/checkin/room"));
    click("Change details");
    expect(screen.getByLabelText("Number: saved, ends in 78Z")).toBeDefined();
  });

  it("sends the link to whoever knows the code and the email", async () => {
    window.history.replaceState(null, "", "/checkin/find?hotel=h1");
    const sent = fakeApi({ "GET /api/checkin/hotels/h1": STAY.hotel });
    render(<FindPage />);
    await screen.findByRole("heading", { name: "Find your booking" });
    fireEvent.change(screen.getByLabelText("Booking code"), { target: { value: "AB12CD34" } });
    fireEvent.change(screen.getByLabelText("Email you booked with"), {
      target: { value: "ana@example.com" },
    });
    fireEvent.submit(screen.getByRole("button", { name: "Send me the link" }));
    await screen.findByRole("heading", { name: "Check your email" });
    expect(sent.at(-1)?.body).toEqual({
      hotelId: "h1",
      code: "AB12CD34",
      email: "ana@example.com",
    });
    click("Try again");
  });

  it("says when a hotel does not offer it", async () => {
    window.history.replaceState(null, "", "/checkin/find?hotel=h2");
    const body = { message: "This check-in link does not work" };
    fakeApi({ "GET /api/checkin/hotels/h2": Response.json(body, { status: 404 }) });
    render(<FindPage />);
    expect(await screen.findByText(/not available/)).toBeDefined();
  });

  it("says when the link does not work", async () => {
    window.location.hash = "wrong";
    const body = { message: "This check-in link does not work" };
    fakeApi({ "GET /api/checkin/stay": Response.json(body, { status: 404 }) });
    render(<CheckinPage />);
    expect(await screen.findByText(body.message)).toBeDefined();
  });
});

const DESK = {
  name: "Hotel Mar",
  hotelId: "h1",
  canManage: true,
  keys: [{ id: "k1", name: "Old site", createdAt: "2027-01-01", lastUsedAt: null }],
  settings: { enabled: true, roomChoice: false, color: null, logo: null },
  stays: [
    {
      bookingId: "b1",
      guest: "Ana Gil",
      code: "AB12CD34",
      email: "ana@example.com",
      room: "101",
      checkIn: "2027-03-02",
      status: "confirmed",
      progress: "done",
      travellers: 1,
      arrivalTime: "18:30",
    },
  ],
};

describe("the hotel's side", () => {
  const open = async (canManage = true) => {
    const sent = fakeApi({
      "GET /api/me": { id: "u1", email: "jane@example.com", name: "Jane" },
      "GET /api/hotels": [{ id: "h1", name: "Hotel Mar" }],
      "GET /api/hotels/h1/checkin": { ...DESK, canManage },
      "POST /api/hotels/h1/checkin/b1/link": {},
    });
    render(<ArrivalsPage />);
    await screen.findByRole("switch", { name: "Online check-in" });
    return sent;
  };

  it("lets a manager turn options on and send a link", async () => {
    const sent = await open();
    fireEvent.click(screen.getByRole("switch", { name: "Guests choose their room" }));
    await waitFor(() =>
      expect(sent.map((each) => each.call)).toContain("PUT /api/hotels/h1/checkin/settings"),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Email the check-in link to Ana Gil" }),
      ).toHaveProperty("disabled", false),
    );
    click("Email the check-in link to Ana Gil");
    await waitFor(() =>
      expect(sent.map((each) => each.call)).toContain("POST /api/hotels/h1/checkin/b1/link"),
    );
  });

  it("lets a manager set the look and handle keys", async () => {
    const sent = await open();
    const made = () => sent.map((each) => each.call);
    click("Teal");
    await waitFor(() => expect(made()).toContain("PUT /api/hotels/h1/checkin/settings"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Create key" })).toHaveProperty("disabled", false),
    );
    fireEvent.change(screen.getByLabelText("Name of the new key"), { target: { value: "Web" } });
    fireEvent.submit(screen.getByRole("button", { name: "Create key" }));
    await waitFor(() => expect(made()).toContain("POST /api/hotels/h1/checkin/keys"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove key" })).toHaveProperty("disabled", false),
    );
    click("Remove key");
    const [, confirm] = screen.getAllByRole("button", { name: "Remove key", hidden: true });
    fireEvent.click(confirm as HTMLElement);
    await waitFor(() => expect(made()).toContain("DELETE /api/hotels/h1/checkin/keys/k1"));
  });

  it("does not let reception change the settings", async () => {
    await open(false);
    expect(screen.getByRole("switch", { name: "Online check-in" })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("shows what to sign, and makes a link to copy", async () => {
    fakeApi({
      "GET /api/hotels/h1/checkin/b1": {
        hotel: { name: "Hotel Mar", city: "Sitges" },
        room: "101",
        checkIn: "2027-03-02",
        checkOut: "2027-03-04",
        travellers: [
          { ...PERSON, documentNumber: "12345678Z", documentSupport: "ABC", signs: true },
          { ...PERSON, id: "t2", firstName: "Leo", documentType: null, signs: false },
        ],
      },
      "POST /api/hotels/h1/checkin/b1/link": { url: "http://hotel.example/checkin#abc" },
    });
    const print = vi.fn();
    vi.stubGlobal("print", print);
    render(<Registration hotelId="h1" bookingId="b1" />);
    await screen.findByRole("heading", { name: "Ana Gil" });
    expect(screen.getByText("Under 14: no signature needed.")).toBeDefined();
    click("Print to sign");
    expect(print).toHaveBeenCalled();
    click("Create a link to copy");
    expect(await screen.findByLabelText("Check-in link")).toBeDefined();
  });
});
