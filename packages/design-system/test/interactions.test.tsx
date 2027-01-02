// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AppShell,
  Button,
  CopyField,
  PasswordField,
  ProposalCard,
  Switch,
  Toaster,
  toast,
} from "../src/index.js";

afterEach(cleanup);

describe("interactions", () => {
  it("shows and hides the password", () => {
    render(<PasswordField label="Password" />);
    const input = screen.getByLabelText("Password");
    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(input.getAttribute("type")).toBe("password");
    fireEvent.click(toggle);
    expect(input.getAttribute("type")).toBe("text");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle);
    expect(input.getAttribute("type")).toBe("password");
  });

  it("asks to flip a switch without moving on its own", () => {
    const onChange = vi.fn();
    render(<Switch label="Two-step verification" checked={false} onChange={onChange} />);
    const toggle = screen.getByRole("switch", { name: "Two-step verification" });
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });

  it("copies the value of a copy field", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<CopyField label="Link" value="https://example.com/x" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(writeText).toHaveBeenCalledWith("https://example.com/x");
  });

  it("does not click a disabled button", () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Go
      </Button>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("confirms and discards a proposal, each with its own button", () => {
    const onConfirm = vi.fn();
    const onDiscard = vi.fn();
    render(
      <ProposalCard
        proposedBy="Claude"
        title="Change your name"
        from="Jane"
        to="Jane D."
        onConfirm={onConfirm}
        onDiscard={onDiscard}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm change" }));
    expect([onConfirm.mock.calls.length, onDiscard.mock.calls.length]).toEqual([1, 0]);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onDiscard).toHaveBeenCalledOnce();
  });

  it("signs out from the shell", () => {
    const onSignOut = vi.fn();
    render(
      <AppShell
        links={[]}
        currentPath="/"
        userName="Jane"
        userHref="/account"
        onSignOut={onSignOut}
        title="Home"
      >
        {null}
      </AppShell>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it("shows a toast", async () => {
    render(<Toaster />);
    act(() => void toast.success("Saved"));
    expect(await screen.findByText("Saved")).not.toBeNull();
  });

  it("closes a toast when its time is up, pointer or not", async () => {
    render(<Toaster />);
    act(() => void toast.success("Short", { duration: 50 }));
    fireEvent.mouseEnter((await screen.findByText("Short")).closest("li") as HTMLElement);
    await waitFor(() => expect(screen.queryByText("Short")).toBeNull());
  });
});
