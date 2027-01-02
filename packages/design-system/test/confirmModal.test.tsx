// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmModal } from "../src/index.js";
import { addDialogMethods } from "./dialog.js";

addDialogMethods();
afterEach(cleanup);

describe("ConfirmModal", () => {
  it("does nothing until confirmed, and hands over what was typed", () => {
    const confirm = vi.fn();
    const close = vi.fn();
    render(
      <ConfirmModal title="Remove Ann?" confirm="Remove" onConfirm={confirm} onClose={close}>
        <input name="password" defaultValue="secret" aria-label="Password" />
      </ConfirmModal>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(close).toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(confirm).toHaveBeenCalledWith({ password: "secret" });
  });
});
