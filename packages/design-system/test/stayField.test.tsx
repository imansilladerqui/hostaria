// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StayField } from "../src/stayField.js";

afterEach(cleanup);

const show = (min?: string) =>
  render(
    <StayField
      label="Stay"
      checkInName="checkIn"
      checkOutName="checkOut"
      defaultCheckIn="2027-03-10"
      defaultCheckOut="2027-03-11"
      min={min}
      maxNights={30}
    />,
  );
const values = () =>
  Array.from(document.querySelectorAll<HTMLInputElement>("input[type=hidden]")).map(
    (input) => input.value,
  );
const open = () => fireEvent.click(screen.getByRole("button", { name: /night/ }));
const day = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", {
    name: new RegExp(`^\\w+,? ${name.slice(name.indexOf(" ") + 1)}$`),
  });
const key = (name: string) => fireEvent.keyDown(document.activeElement as Element, { key: name });
const focused = () => document.activeElement?.getAttribute("aria-label");

describe("StayField", () => {
  it("picks check-in, then check-out, and shades the nights between", () => {
    show();
    open();
    fireEvent.click(day("Monday 15 March 2027"));
    expect(values()).toEqual(["2027-03-10", "2027-03-11"]);
    // An earlier day starts over instead of ending the stay.
    fireEvent.click(day("Friday 12 March 2027"));
    const shaded = (name: string) => day(name).parentElement?.classList.contains("bg-action-tint");
    fireEvent.mouseEnter(day("Tuesday 16 March 2027"));
    expect(shaded("Sunday 14 March 2027")).toBe(true);
    expect(shaded("Wednesday 17 March 2027")).toBe(false);
    fireEvent.click(day("Thursday 18 March 2027"));
    expect(shaded("Wednesday 17 March 2027")).toBe(true);
    expect(shaded("Friday 19 March 2027")).toBe(false);
    expect(values()).toEqual(["2027-03-12", "2027-03-18"]);
    expect(screen.getByText("6 nights")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("button", { name: "Next month" })).toBeNull();
  });

  it("does not start before the first day allowed, nor last too long", () => {
    show("2027-03-10");
    open();
    expect(day("Tuesday 9 March 2027").disabled).toBe(true);
    const previous = screen.getByRole<HTMLButtonElement>("button", { name: "Previous month" });
    expect(previous.disabled).toBe(true);
    fireEvent.click(day("Wednesday 10 March 2027"));
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(day("Saturday 10 April 2027").disabled).toBe(true);
    expect(day("Friday 9 April 2027").disabled).toBe(false);
  });

  it("moves with the keyboard, and Escape keeps what there was", () => {
    show("2027-03-10");
    open();
    expect(focused()).toContain("10 March 2027");
    key("ArrowLeft");
    expect(focused()).toContain("10 March 2027");
    key("ArrowDown");
    key("ArrowRight");
    expect(focused()).toContain("18 March 2027");
    key("PageDown");
    expect(screen.getByText("April 2027")).toBeDefined();
    key("PageUp");
    key("ArrowUp");
    key("Tab");
    key("Escape");
    expect(values()).toEqual(["2027-03-10", "2027-03-11"]);
    expect(screen.queryByText("March 2027")).toBeNull();
    open();
    open();
    expect(screen.queryByText("March 2027")).toBeNull();
  });
});
