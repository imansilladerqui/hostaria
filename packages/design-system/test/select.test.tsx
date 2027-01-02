// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SelectField } from "../src/select.js";

afterEach(cleanup);

const field = () => screen.getByRole("combobox", { name: "Room" });
const press = (key: string) => fireEvent.keyDown(field(), { key });
const rooms = ["101", "102", "203"].map((room) => (
  <option key={room} value={`r${room}`}>
    Room {room}
  </option>
));

describe("SelectField", () => {
  it("picks with the pointer, and tells the form and its owner", () => {
    const changed = vi.fn();
    render(
      <form aria-label="Stay">
        <SelectField label="Room" name="room" onChange={(event) => changed(event.target.value)}>
          {rooms}
        </SelectField>
      </form>,
    );
    const sent = () => new FormData(screen.getByRole<HTMLFormElement>("form")).get("room");
    expect(sent()).toBe("r101");
    fireEvent.click(field());
    fireEvent.click(screen.getByRole("option", { name: "Room 102" }));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(field().textContent).toBe("Room 102");
    expect(sent()).toBe("r102");
    expect(changed).toHaveBeenCalledWith("r102");
  });

  it("works from the keyboard, and Escape keeps what was there", () => {
    render(
      <SelectField label="Room" defaultValue="r102">
        {rooms}
      </SelectField>,
    );
    press("ArrowDown");
    press("ArrowDown");
    press("Escape");
    expect(field().textContent).toBe("Room 102");
    press("Enter");
    press("End");
    press("Enter");
    expect(field().textContent).toBe("Room 203");
    "room 101".split("").forEach((key) => {
      if (key !== " ") press(key);
    });
    press("ArrowUp");
    press("Home");
    press("Enter");
    expect(field().textContent).toBe("Room 101");
  });
});
