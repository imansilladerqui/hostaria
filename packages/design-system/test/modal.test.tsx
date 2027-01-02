// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Modal } from "../src/modal.js";
import { addDialogMethods } from "./dialog.js";

addDialogMethods();
afterEach(cleanup);

describe("Modal", () => {
  it("opens named by its title and asks to close on Escape", async () => {
    const close = vi.fn();
    render(
      <Modal title="Add a hotel" description="One place" error="Taken" onClose={close}>
        <input aria-label="Hotel name" />
      </Modal>,
    );
    const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Add a hotel" });
    expect(dialog.open).toBe(true);
    // What went wrong is a notice inside the dialog, so it is above it and not behind.
    expect(dialog.contains(await screen.findByText("Taken"))).toBe(true);
    expect(screen.queryByRole("button")).toBeNull();
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("closes on a click outside, but not on one that started inside", () => {
    const close = vi.fn();
    render(
      <Modal title="Add" onClose={close}>
        <span>inside</span>
      </Modal>,
    );
    const dialog = screen.getByRole("dialog");
    fireEvent.mouseDown(screen.getByText("inside"));
    fireEvent.click(dialog);
    fireEvent.mouseDown(dialog);
    fireEvent.click(screen.getByText("inside"));
    expect(close).not.toHaveBeenCalled();
    fireEvent.mouseDown(dialog);
    fireEvent.click(dialog);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("is closed while still in the page, so that focus can go back", () => {
    const attached: boolean[] = [];
    const original = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      attached.push(this.isConnected);
    };
    render(
      <Modal title="Add" onClose={() => {}}>
        x
      </Modal>,
    ).unmount();
    HTMLDialogElement.prototype.close = original;
    expect(attached).toEqual([true]);
  });
});
