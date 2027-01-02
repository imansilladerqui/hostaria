import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AccountPage from "@/app/account/page";
import { fakeApi } from "./server";

const passkey = vi.hoisted(() => ({
  startAuthentication: vi.fn(async () => ({ id: "assertion" })),
  startRegistration: vi.fn(async () => ({ id: "registration" })),
}));
vi.mock("@simplewebauthn/browser", () => passkey);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
  usePathname: () => "/account",
}));

const USER = { id: "1", name: "Jane", email: "jane@example.com", isAdmin: false };
const WHEN = "2026-12-31T10:00:00Z";
const factor = (id: string, label: string) => ({ id, label, createdAt: WHEN });

const routes = (over: Record<string, unknown> = {}) => ({
  "GET /api/me": USER,
  "GET /api/proposals": [],
  "GET /api/factors": { factors: [], recentSignIn: true },
  "GET /api/connections": { apps: [], sessions: [] },
  "POST /api/factors/passkey/options": {},
  "POST /api/factors/confirm/options": {},
  ...over,
});
const open = async (over: Record<string, unknown> = {}) => {
  const sent = fakeApi(routes(over));
  render(<AccountPage />);
  await screen.findByRole("switch");
  return sent;
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const toggle = () => fireEvent.click(screen.getByRole("switch"));
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const called = (sent: { call: string; body: unknown }[], call: string, body?: unknown) =>
  waitFor(() => expect(sent).toContainEqual({ call, body }));
const idle = () =>
  waitFor(() => expect(screen.getByRole<HTMLButtonElement>("switch").disabled).toBe(false));

beforeEach(() => vi.clearAllMocks());

describe("two-step verification", () => {
  it("adds a passkey without questions right after signing in", async () => {
    const sent = await open();
    toggle();
    await called(sent, "POST /api/factors/passkey", {
      response: { id: "registration" },
      label: expect.any(String),
    });
    expect(await screen.findByText("Passkey added")).toBeDefined();
  });

  it("asks for the password when the sign-in is old, and can be cancelled", async () => {
    const sent = await open({ "GET /api/factors": { factors: [], recentSignIn: false } });
    toggle();
    click("Cancel");
    toggle();
    fill("Your password", "secret-password");
    click("Continue");
    await called(sent, "POST /api/factors/passkey/options", { password: "secret-password" });
  });

  it("shows only the second step to an administrator who has none", async () => {
    await open({ "GET /api/me": { ...USER, isAdmin: true, secondFactorMissing: true } });
    expect(screen.getByRole("status").textContent).toContain("Administrators need");
    expect(screen.queryByText("Jane")).toBeDefined();
    expect(screen.queryByText("Your password")).toBeNull();
  });

  it("does not let an administrator turn it off", async () => {
    await open({
      "GET /api/me": { ...USER, isAdmin: true },
      "GET /api/factors": { factors: [factor("a", "Mac")], recentSignIn: false },
    });
    const off = screen.getByRole("switch") as HTMLButtonElement;
    expect(off.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Remove" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("confirms with the passkey to turn it off", async () => {
    const sent = await open({
      "GET /api/factors": { factors: [factor("a", "Mac")], recentSignIn: false },
    });
    toggle();
    expect(screen.getByText(/removes your passkeys/)).toBeDefined();
    click("Turn off");
    await called(sent, "POST /api/factors/disable", { assertion: { id: "assertion" } });
    await idle();
    // Removing the only passkey is the same as turning it off.
    click("Remove");
    expect(screen.getByText(/removes your passkeys/)).toBeDefined();
  });

  it("removes one of several passkeys and adds another", async () => {
    const sent = await open({
      "GET /api/factors": {
        factors: [factor("a", "Mac"), factor("b", "Phone")],
        recentSignIn: true,
      },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[1] as HTMLElement);
    click("Remove passkey");
    await called(sent, "POST /api/factors/b/remove", {});
    await idle();
    click("Add another device");
    await called(sent, "POST /api/factors/passkey/options", {});
  });

  it("says when the passkey prompt is closed", async () => {
    const cancelled = Object.assign(new Error("no"), { name: "NotAllowedError" });
    passkey.startRegistration.mockRejectedValueOnce(cancelled);
    await open();
    toggle();
    expect(await screen.findByText(/The passkey was not used/)).toBeDefined();
  });
});

describe("password", () => {
  it("is changed with the passkey when there is one, and can be cancelled", async () => {
    const sent = await open({
      "GET /api/factors": { factors: [factor("a", "Mac")], recentSignIn: false },
    });
    click("Change password");
    click("Cancel");
    click("Change password");
    fill("New password", "a-brand-new-password");
    click("Save password");
    await called(sent, "POST /api/password", {
      assertion: { id: "assertion" },
      newPassword: "a-brand-new-password",
    });
  });
});

describe("profile", () => {
  it("saves the name and removes the photo", async () => {
    const sent = await open({ "GET /api/me": { ...USER, avatarUrl: "data:," } });
    fill("Your name", "Jane D");
    click("Save name");
    await called(sent, "PATCH /api/me/name", { name: "Jane D" });
    click("Remove photo");
    await called(sent, "DELETE /api/me/avatar", undefined);
    click("Change photo");
  });

  it("shrinks a picture before sending it", async () => {
    vi.stubGlobal("createImageBitmap", async () => ({ width: 40, height: 20, close: () => {} }));
    const context = { fillRect: vi.fn(), drawImage: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
      "data:image/jpeg;base64,QQ==",
    );
    const sent = await open();
    fireEvent.change(screen.getByLabelText("Profile photo"), {
      target: { files: [new File(["x"], "me.png")] },
    });
    await called(sent, "PUT /api/me/avatar", { image: "QQ==" });
    expect(context.drawImage).toHaveBeenCalledWith(
      expect.anything(),
      10,
      0,
      20,
      20,
      0,
      0,
      128,
      128,
    );
    vi.restoreAllMocks();
  });
});

describe("connections and proposals", () => {
  it("closes a browser and revokes an application", async () => {
    const sent = await open({
      "GET /api/connections": {
        sessions: [
          { id: "s1", createdAt: WHEN, current: true, userAgent: "Chrome/1 Macintosh" },
          { id: "s2", createdAt: WHEN, current: false, userAgent: "Firefox/1 Windows" },
        ],
        apps: [{ id: "p1", createdAt: WHEN, current: false, clientName: "Helper" }],
      },
    });
    click("Sign out Firefox (Windows)");
    click("Sign out browser");
    await called(sent, "DELETE /api/connections/sessions/s2", undefined);
    click("Revoke access of Helper");
    click("Revoke access");
    await called(sent, "DELETE /api/connections/apps/p1", undefined);
  });

  it("confirms or discards what an AI proposed", async () => {
    const sent = await open({
      "GET /api/proposals": [
        { id: "q", clientName: "Claude", kind: "change_name", payload: { name: "New" } },
      ],
    });
    click("Confirm change");
    await called(sent, "POST /api/proposals/q/confirm", undefined);
    click("Discard");
    await called(sent, "POST /api/proposals/q/reject", undefined);
  });

  it("shows why a change did not happen", async () => {
    await open({
      "PATCH /api/me/name": Response.json({ message: "Too short" }, { status: 422 }),
    });
    fill("Your name", "Jo");
    click("Save name");
    expect(await screen.findByText("Too short")).toBeDefined();
  });
});
