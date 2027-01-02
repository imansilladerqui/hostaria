import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HotelPage from "@/app/hotels/[id]/page";
import TeamPage from "@/app/hotels/[id]/team/page";
import HotelsPage from "@/app/hotels/page";
import { describeEntry } from "@/modules/activity/describe";
import { Proposals } from "@/modules/activity/proposals";
import { english } from "./english";
import { fakeApi } from "./server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
  useParams: () => ({ id: "h1" }),
  usePathname: () => "/hotels",
}));

const ADMIN = { id: "1", name: "Jane", email: "jane@example.com", isAdmin: true };
const CLERK = { id: "3", name: "Rui", email: "rui@example.com" };
const HOTEL = {
  id: "h1",
  name: "Hotel Mar",
  city: "Sitges",
  timezone: "Europe/Madrid",
  currency: "EUR",
  role: null,
  canManage: true,
  team: [
    { id: "2", name: "Mara", email: "mara@example.com", role: "manager", invited: true },
    { id: "3", name: "Rui", email: "rui@example.com", role: "reception", invited: false },
  ],
};
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const ready = (name: string) =>
  waitFor(() =>
    expect(screen.getAllByRole<HTMLButtonElement>("button", { name })[0]?.disabled).toBe(false),
  );
const calls = (sent: { call: string }[]) => sent.map((request) => request.call);

describe("hotels", () => {
  it("lists them and lets an administrator add one", async () => {
    const sent = fakeApi({
      "GET /api/me": ADMIN,
      "GET /api/hotels": [{ ...HOTEL, role: "manager" }],
      "POST /api/hotels": {},
    });
    render(<HotelsPage />);
    expect(await screen.findByRole("link", { name: "Hotel Mar" })).toBeDefined();
    click("Add hotel");
    fill("Hotel name", "Hotel Sol");
    fill("City", "Cadiz");
    click("Create hotel");
    expect(await screen.findByText("Hotel created")).toBeDefined();
    expect(sent).toContainEqual({
      call: "POST /api/hotels",
      body: { name: "Hotel Sol", city: "Cadiz", timezone: "Europe/Madrid", currency: "EUR" },
    });
  });

  it("says when there are none, and when one cannot be created", async () => {
    fakeApi({
      "GET /api/me": ADMIN,
      "GET /api/hotels": [],
      "POST /api/hotels": Response.json({ message: "Check the data" }, { status: 422 }),
    });
    render(<HotelsPage />);
    expect(await screen.findByText("There are no hotels yet.")).toBeDefined();
    click("Add hotel");
    fill("Hotel name", "Hotel Sol");
    fill("City", "Cadiz");
    click("Create hotel");
    expect(await screen.findByText("Check the data")).toBeDefined();
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a hotel", () => {
  it("lets a manager run the team", async () => {
    const sent = fakeApi({
      "GET /api/me": ADMIN,
      "GET /api/hotels/h1": HOTEL,
      "POST /api/hotels/h1/staff": { email: "new@example.com", url: "http://x.test/invitation#t" },
      "POST /api/hotels/h1/staff/2/resend": { email: "mara@example.com", savedAs: ".mail/a.html" },
    });
    render(<TeamPage />);
    await screen.findByRole("button", { name: "Resend the invitation to Mara" });
    click("Resend the invitation to Mara");
    click("Resend invitation");
    expect(await screen.findByText(/No email service yet/)).toBeDefined();

    await ready("Remove Mara");
    click("Remove Mara");
    click("Go back");
    click("Remove Mara");
    click("Remove from hotel");
    await waitFor(() => expect(calls(sent)).toContain("DELETE /api/hotels/h1/staff/2"));

    await ready("Invite someone");
    click("Invite someone");
    fill("Name", "New");
    fill("Email", "new@example.com");
    click("Send invitation");
    expect(await screen.findByText("Invitation link")).toBeDefined();
    expect(await screen.findByText("Email sent to new@example.com")).toBeDefined();
    click("Done");
    expect(screen.queryByText("Invitation link")).toBeNull();
  });

  it("lets a manager change the details", async () => {
    const sent = fakeApi({ "GET /api/me": ADMIN, "GET /api/hotels/h1": HOTEL });
    render(<HotelPage />);
    await screen.findByRole("button", { name: "Save details" });
    click("Save details");
    expect(await screen.findByText("Details saved")).toBeDefined();
    expect(calls(sent)).toContain("PATCH /api/hotels/h1");
  });

  it("shows reception the team without controls", async () => {
    fakeApi({ "GET /api/me": CLERK, "GET /api/hotels/h1": { ...HOTEL, canManage: false } });
    const overview = render(<HotelPage />);
    expect(await screen.findByText("Europe/Madrid")).toBeDefined();
    overview.unmount();
    render(<TeamPage />);
    expect(await screen.findByText("Mara")).toBeDefined();
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
    expect(screen.queryByText("Invite someone")).toBeNull();
  });

  it("shows the reason when something fails", async () => {
    fakeApi({
      "GET /api/me": ADMIN,
      "GET /api/hotels/h1": { ...HOTEL, team: [] },
      "POST /api/hotels/h1/staff": Response.json({ message: "Already there" }, { status: 409 }),
    });
    render(<TeamPage />);
    expect(await screen.findByText("Nobody is on the team yet.")).toBeDefined();
    click("Invite someone");
    fill("Name", "New");
    fill("Email", "new@example.com");
    click("Send invitation");
    expect(await screen.findByText("Already there")).toBeDefined();
  });
});

describe("what an AI proposed", () => {
  it("says who would be invited and where", () => {
    const decide = vi.fn();
    render(
      <Proposals
        currentName="Jane"
        onDecide={decide}
        proposals={[
          {
            id: "p",
            clientName: "Claude",
            kind: "invite_staff",
            payload: { hotel: "Hotel Mar", name: "Ivy", email: "ivy@example.com", role: "manager" },
          },
        ]}
      />,
    );
    expect(screen.getByText("Invite someone to Hotel Mar")).toBeDefined();
    click("Confirm change");
    expect(decide).toHaveBeenCalledWith("p", "confirm");
  });

  it("is described in the log", () => {
    const entry = {
      id: "1",
      actorName: "Jane",
      channel: "ui" as const,
      clientName: null,
      action: "staff.removed",
      detail: { email: "a@example.com", hotel: "Hotel Mar" },
      createdAt: "2026-12-31T10:00:00Z",
    };
    expect(describeEntry(entry, english)).not.toBe("staff.removed");
  });
});
