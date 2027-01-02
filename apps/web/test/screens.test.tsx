import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AdminsPage from "@/app/admins/page";
import ConnectPage from "@/app/connect/[uid]/page";
import ForgotPage from "@/app/forgot/page";
import { PasswordPanel } from "@/modules/platform/passwordPanel";
import { ProfileHeader } from "@/modules/platform/profileHeader";
import { fakeApi } from "./server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
  useParams: () => ({ uid: "abc" }),
  usePathname: () => "/admins",
}));

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("connecting an application", () => {
  it("keeps saying that the request expired", async () => {
    fakeApi({
      "GET /api/interaction/abc/details": new Response("{}", { status: 400 }),
      "GET /api/me": new Response("{}", { status: 401 }),
    });
    render(<ConnectPage />);
    expect(await screen.findByText(/This request has expired/)).toBeDefined();
  });

  it("warns that the application chose its own name", async () => {
    fakeApi({
      "GET /api/interaction/abc/details": {
        clientName: "Helper",
        redirectHost: "127.0.0.1:5000",
        usesAi: false,
        verified: false,
      },
      "GET /api/me": { id: "1", name: "Jane", email: "jane@example.com" },
    });
    render(<ConnectPage />);
    expect(await screen.findByText(/has not checked it/)).toBeDefined();
  });
});

describe("my account", () => {
  it("offers to save the name only once it changes", () => {
    const onSave = vi.fn();
    render(
      <ProfileHeader
        user={{ id: "1", name: "Jane", email: "jane@example.com" }}
        onSave={onSave}
        onPhoto={() => {}}
        onRemovePhoto={() => {}}
      />,
    );
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save name" });
    expect(save.disabled).toBe(true);
    fill("Your name", "Jane D");
    expect(save.disabled).toBe(false);
  });

  it("changes the password with the current one", async () => {
    const sent = fakeApi({});
    render(
      <PasswordPanel
        hasPasskey={false}
        onChange={async (action) => {
          await action();
          return true;
        }}
      />,
    );
    click("Change password");
    fill("Current password", "the-old-one");
    fill("New password", "the-new-one-is-long");
    click("Save password");
    await waitFor(() =>
      expect(sent).toEqual([
        {
          call: "POST /api/password",
          body: { password: "the-old-one", newPassword: "the-new-one-is-long" },
        },
      ]),
    );
  });
});

describe("forgot password", () => {
  it("does not say whether the account exists", async () => {
    const sent = fakeApi({});
    render(<ForgotPage />);
    fill("Email", "jane@example.com");
    click("Send me a link");
    expect(await screen.findByText(/If there is an account/)).toBeDefined();
    expect(sent[0]?.call).toBe("POST /api/password/forgot");
  });
});

describe("administrators", () => {
  it("removes one only after confirming with the password", async () => {
    const sent = fakeApi({
      "GET /api/me": { id: "1", name: "Jane", email: "jane@example.com", isAdmin: true },
      "GET /api/admins": [
        { id: "1", name: "Jane", email: "jane@example.com", invited: false },
        { id: "2", name: "John", email: "john@example.com", invited: false },
      ],
      "GET /api/factors": { factors: [], recentSignIn: true },
    });
    render(<AdminsPage />);
    // Only one button: nobody removes themselves.
    fireEvent.click(await screen.findByRole("button", { name: "Remove John" }));
    fill("Confirm with your password", "my-password");
    click("Remove administrator");
    await waitFor(() =>
      expect(sent).toContainEqual({
        call: "POST /api/admins/2/remove",
        body: { password: "my-password" },
      }),
    );
  });

  it("hides the link once sent and can send it again", async () => {
    const sent = fakeApi({
      "GET /api/me": { id: "1", name: "Jane", email: "jane@example.com", isAdmin: true },
      "GET /api/admins": [{ id: "2", name: "John", email: "john@example.com", invited: true }],
      "GET /api/factors": { factors: [], recentSignIn: true },
      "POST /api/admins": { email: "john@example.com", url: "http://x.test/invitation#abc" },
      "POST /api/invitations/send": {},
      "POST /api/admins/2/invitation/resend": {},
    });
    render(<AdminsPage />);
    await screen.findByRole("button", { name: "Cancel the invitation of John" });
    click("Add administrator");
    fill("Name", "John");
    fill("Email", "john@example.com");
    fill("Your password", "my-password");
    click("Create invitation link");
    fireEvent.click(await screen.findByRole("button", { name: "Send by email" }));
    await waitFor(() => expect(screen.queryByText("Invitation link")).toBeNull());
    await waitFor(() =>
      expect(
        screen.getByRole<HTMLButtonElement>("button", { name: "Resend the invitation to John" })
          .disabled,
      ).toBe(false),
    );
    click("Resend the invitation to John");
    click("Resend invitation");
    await waitFor(() =>
      expect(sent.map((request) => request.call)).toContain("POST /api/admins/2/invitation/resend"),
    );
  });
});
