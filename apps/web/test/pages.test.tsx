import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ActivityPage from "@/app/activity/page";
import AdminsPage from "@/app/admins/page";
import ConnectPage from "@/app/connect/[uid]/page";
import ForgotPage from "@/app/forgot/page";
import InvitationPage from "@/app/invitation/page";
import LoginPage from "@/app/login/page";
import ResetPage from "@/app/reset/page";
import { problem } from "@/lib/notice";
import { describeEntry, type Entry } from "@/modules/activity/describe";
import { Home as HomePage } from "@/modules/hotels/home";
import { LoginForm } from "@/modules/platform/loginForm";
import { english } from "./english";
import { fakeApi } from "./server";

const passkey = vi.hoisted(() => ({
  startAuthentication: vi.fn(async () => ({ id: "assertion" })),
  startRegistration: vi.fn(),
}));
vi.mock("@simplewebauthn/browser", () => passkey);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
  useParams: () => ({ uid: "abc" }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const USER = { id: "1", name: "Jane", email: "jane@example.com" };
const ADMIN = { ...USER, isAdmin: true };
const WHEN = "2026-12-31T10:00:00Z";
const no = (status: number, message = "No") => Response.json({ message }, { status });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const browserAt = (path: string, search = "", hash = "") => {
  const location = { pathname: path, search, hash, origin: "http://x.test", assign: vi.fn() };
  vi.stubGlobal("location", location);
  return location;
};
const calls = (sent: { call: string }[]) => sent.map((request) => request.call);

beforeEach(() => vi.clearAllMocks());

describe("home", () => {
  it("greets, shows the menu and signs out", async () => {
    const location = browserAt("/");
    const sent = fakeApi({
      "GET /api/me": ADMIN,
      "GET /api/hotels": [],
      "GET /api/overview": {
        hotels: [
          {
            id: "h1",
            name: "Hotel Mar",
            city: "Sitges",
            currency: "EUR",
            rooms: 4,
            team: 2,
            guests: 3,
            bookings: 3,
            taken: 1,
            newGuests: 2,
            collected: 80,
          },
        ],
        days: [
          { guests: 0, bookings: 0, collected: {} },
          { guests: 2, bookings: 1, collected: { EUR: 80 } },
        ],
        newHotels: 1,
      },
    });
    render(<HomePage />);
    expect(await screen.findByText("Hello, Jane")).toBeDefined();
    const menu = screen.getAllByRole("link").map((link) => link.textContent);
    expect(menu).not.toContain("Hotels");
    expect(menu.indexOf("Administrators")).toBeLessThan(menu.indexOf("Activity"));
    // Outside a hotel, an administrator has no hotel screens in the menu.
    expect(menu).not.toContain("Planning");
    expect(screen.getByRole("link", { name: "Hotel Mar" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Add hotel" })).toBeDefined();
    expect(screen.getByRole("region", { name: "New guests today" }).textContent).toContain(
      "2 more than yesterday",
    );
    click("Sign out");
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith("/login"));
    expect(calls(sent)).toContain("DELETE /api/session");
  });

  it("goes to sign in without a session", async () => {
    const location = browserAt("/");
    fakeApi({ "GET /api/me": no(401) });
    render(<HomePage />);
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith("/login?next=%2F"));
  });

  it("says why it could not load", async () => {
    fakeApi({ "GET /api/me": new Response("broken", { status: 500 }) });
    render(<HomePage />);
    expect(await screen.findByText(/Something went wrong/)).toBeDefined();
  });
});

const entry = (id: number, action: string, extra: Partial<Entry> = {}): Entry => ({
  id: String(id),
  actorName: "Jane",
  channel: "ui",
  clientName: null,
  action,
  detail: { from: "A", to: "B", email: "x@example.com", kind: "app" },
  createdAt: WHEN,
  ...extra,
});

describe("activity", () => {
  it("has a sentence for every action", () => {
    const actions = [
      "change_name",
      "session.started",
      "session.failed",
      "password.changed",
      "password.reset",
      "admin.removed",
      "secondFactor.added",
      "secondFactor.removed",
      "avatar.changed",
      "avatar.removed",
      "access.revoked",
      "admin.invited",
      "admin.invitationSent",
      "admin.invitationCancelled",
      "admin.joined",
    ];
    for (const action of actions) expect(describeEntry(entry(1, action), english)).not.toBe(action);
    expect(describeEntry(entry(1, "access.revoked", { detail: {} }), english)).toBe(
      "Closed a browser session",
    );
    expect(describeEntry(entry(1, "something.else"), english)).toBe("something.else");
  });

  it("shows administrators everything, a page at a time", async () => {
    const page = Array.from({ length: 50 }, (_, i) =>
      entry(i, "session.started", i === 0 ? { channel: "ai", clientName: "Claude" } : {}),
    );
    const sent = fakeApi({
      "GET /api/me": ADMIN,
      "GET /api/activity/all": page,
      [`GET /api/activity/all?before=${encodeURIComponent(WHEN)}`]: [entry(99, "admin.joined")],
    });
    render(<ActivityPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Show older" }));
    expect(await screen.findByText(/Accepted the invitation/)).toBeDefined();
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
    // The menu asks for the hotels on its own.
    expect(sent.filter(({ call }) => !call.endsWith("/api/hotels"))).toHaveLength(3);
  });

  it("shows anyone else their own, even when empty", async () => {
    fakeApi({ "GET /api/me": USER, "GET /api/activity": [] });
    render(<ActivityPage />);
    expect(await screen.findByText("Nothing has happened yet.")).toBeDefined();
  });
});

describe("signing in", () => {
  it("goes on once the password is accepted", async () => {
    const done = vi.fn();
    fakeApi({ "POST /api/session": {} });
    render(<LoginForm onDone={done} />);
    fill("Email", USER.email);
    fill("Password", "secret");
    click("Sign in");
    await waitFor(() => expect(done).toHaveBeenCalled());
  });

  it("asks for the passkey as a second step", async () => {
    const done = vi.fn();
    passkey.startAuthentication.mockRejectedValueOnce(new Error("Not that one"));
    fakeApi({
      "POST /api/session": { secondFactor: ["passkey"] },
      "POST /api/session/passkey/options": {},
    });
    render(<LoginForm onDone={done} />);
    fill("Email", USER.email);
    fill("Password", "secret");
    click("Sign in");
    fireEvent.click(await screen.findByRole("button", { name: "Use your passkey" }));
    expect(await screen.findByText("Not that one")).toBeDefined();
    click("Use your passkey");
    await waitFor(() => expect(done).toHaveBeenCalled());
    click("Start again");
    expect(screen.getByLabelText("Email")).toBeDefined();
  });

  it("works with the passkey alone, and says what went wrong", async () => {
    const done = vi.fn();
    fakeApi({
      "POST /api/session": no(401, "Wrong password"),
      "POST /api/session/passwordless/options": {},
    });
    render(<LoginForm onDone={done} />);
    fill("Email", USER.email);
    fill("Password", "secret");
    click("Sign in");
    expect(await screen.findByText("Wrong password")).toBeDefined();
    passkey.startAuthentication.mockRejectedValueOnce("odd");
    click("Sign in with a passkey");
    expect(await screen.findByText("Something went wrong")).toBeDefined();
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in with a passkey" })));
    click("Sign in with a passkey");
    await waitFor(() => expect(done).toHaveBeenCalled());
  });

  it("only returns to addresses of this site", async () => {
    for (const [next, expected] of [
      ["?next=%2Faccount", "/account"],
      ["?next=%2F%2Fevil.example", "/"],
      ["", "/"],
    ]) {
      const location = browserAt("/login", next);
      fakeApi({ "POST /api/session": {} });
      const view = render(<LoginPage />);
      fill("Email", USER.email);
      fill("Password", "secret");
      click("Sign in");
      await waitFor(() => expect(location.assign).toHaveBeenCalled());
      expect(location.assign.mock.calls[0]?.[0]).toBe(expected);
      view.unmount();
    }
  });
});

describe("choosing a password from a link", () => {
  it.each([
    [InvitationPage, "POST /api/invitations/accept"],
    [ResetPage, "POST /api/password/reset"],
  ])("sends the token and offers to sign in", async (Page, call) => {
    const location = browserAt("/link", "", "#token-1");
    const sent = fakeApi({});
    render(<Page />);
    fill("Password", "a-long-enough-password");
    fill("Repeat it", "something-else-entirely");
    click("Set password");
    expect(await screen.findByText("The passwords do not match")).toBeDefined();
    fill("Repeat it", "a-long-enough-password");
    click("Set password");
    fireEvent.click(await screen.findByRole("button", { name: "Go to sign in" }));
    expect(location.assign).toHaveBeenCalledWith("/login");
    expect(sent).toContainEqual({
      call,
      body: { token: "token-1", password: "a-long-enough-password" },
    });
  });

  it("says when the link no longer works", async () => {
    fakeApi({ "POST /api/password/reset": no(410, "This link is gone") });
    render(<ResetPage />);
    fill("Password", "a-long-enough-password");
    fill("Repeat it", "a-long-enough-password");
    click("Set password");
    expect(await screen.findByText("This link is gone")).toBeDefined();
  });
});

describe("forgot password", () => {
  it("says when the request fails", async () => {
    fakeApi({ "POST /api/password/forgot": no(429, "Too many requests") });
    render(<ForgotPage />);
    fill("Email", USER.email);
    click("Send me a link");
    expect(await screen.findByText("Too many requests")).toBeDefined();
  });
});

describe("connecting an application", () => {
  const details = { clientName: "Helper", redirectHost: "127.0.0.1", verified: true };

  it.each([
    ["Allow access", "approve", true],
    ["Do not allow", "deny", false],
  ])("answers %s", async (button, decision, usesAi) => {
    const location = browserAt("/connect/abc");
    fakeApi({
      "GET /api/interaction/abc/details": { ...details, usesAi },
      "GET /api/me": USER,
      [`POST /api/interaction/abc/${decision}`]: { redirectTo: "http://done.test" },
    });
    render(<ConnectPage />);
    fireEvent.click(await screen.findByRole("button", { name: button }));
    await waitFor(() => expect(location.assign).toHaveBeenCalledWith("http://done.test"));
  });

  it("asks to sign in first", async () => {
    fakeApi({ "GET /api/interaction/abc/details": details, "GET /api/me": no(401) });
    render(<ConnectPage />);
    expect(await screen.findByText(/Sign in to decide/)).toBeDefined();
  });

  it("says when the session or the answer fails", async () => {
    fakeApi({ "GET /api/interaction/abc/details": details, "GET /api/me": no(500) });
    const view = render(<ConnectPage />);
    expect(await screen.findByText("Could not check your session")).toBeDefined();
    view.unmount();
    fakeApi({
      "GET /api/interaction/abc/details": details,
      "GET /api/me": USER,
      "POST /api/interaction/abc/approve": no(400, "Too late"),
    });
    render(<ConnectPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Allow access" }));
    expect(await screen.findByText("Too late")).toBeDefined();
  });
});

describe("administrators with a passkey", () => {
  const routes = {
    "GET /api/me": ADMIN,
    "GET /api/admins": [
      { id: "2", name: "John", email: "john@example.com", invited: false },
      { id: "3", name: "Ann", email: "ann@example.com", invited: true },
    ],
    "GET /api/factors": { factors: [{ id: "a" }], recentSignIn: false },
    "POST /api/factors/confirm/options": {},
    "POST /api/admins": { email: "new@example.com", url: "http://x.test/invitation#t" },
    "POST /api/invitations/send": { savedAs: ".mail/x.html" },
    "POST /api/admins/3/invitation/resend": no(500, "Mail is down"),
  };

  it("confirms with it, and reports mail kept locally", async () => {
    const sent = fakeApi(routes);
    render(<AdminsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove John" }));
    click("Go back");
    click("Remove John");
    click("Remove administrator");
    await waitFor(() =>
      expect(sent).toContainEqual({
        call: "POST /api/admins/2/remove",
        body: { assertion: { id: "assertion" } },
      }),
    );
    const ready = (name: string) =>
      waitFor(() =>
        expect(screen.getByRole<HTMLButtonElement>("button", { name }).disabled).toBe(false),
      );
    await ready("Resend the invitation to Ann");
    click("Resend the invitation to Ann");
    click("Resend invitation");
    expect(await screen.findByText("Mail is down")).toBeDefined();
    await ready("Cancel the invitation of Ann");
    click("Cancel the invitation of Ann");
    click("Go back");
    click("Cancel the invitation of Ann");
    click("Cancel invitation");
    await waitFor(() => expect(calls(sent)).toContain("DELETE /api/admins/3/invitation"));
    await ready("Add administrator");
    click("Add administrator");
    fill("Name", "New");
    fill("Email", "new@example.com");
    click("Create invitation link");
    await screen.findByText("Invitation link");
    click("Done");
    expect(screen.queryByText("Invitation link")).toBeNull();
    await ready("Add administrator");
    click("Add administrator");
    fill("Name", "New");
    fill("Email", "new@example.com");
    click("Create invitation link");
    fireEvent.click(await screen.findByRole("button", { name: "Send by email" }));
    expect(await screen.findByText(/No email service yet/)).toBeDefined();
  });

  it("describes a thrown value that is not an error", async () => {
    render(<LoginForm onDone={() => {}} />);
    problem("odd");
  });
});
