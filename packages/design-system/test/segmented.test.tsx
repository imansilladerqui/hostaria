// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Floor, RoomCard } from "../src/planning.js";
import { Segmented } from "../src/segmented.js";

afterEach(cleanup);

describe("Segmented", () => {
  it("says which choice is picked and reports another", () => {
    const onChange = vi.fn();
    render(
      <Segmented
        label="View"
        value="building"
        onChange={onChange}
        options={[
          { value: "building", label: "Building" },
          { value: "list", label: "List" },
        ]}
      />,
    );
    expect(screen.getByRole("button", { name: "Building" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(onChange).toHaveBeenCalledWith("list");
  });
});

describe("RoomCard", () => {
  it("shows a room on its floor", () => {
    render(
      <Floor label="1" total={1}>
        <RoomCard number="101" category="Double" price="€90.00" note="Own price" />
      </Floor>,
    );
    expect(screen.getByRole("article", { name: "Room 101, Double" }).textContent).toContain(
      "Own price",
    );
    expect(screen.getByText("1 room")).toBeTruthy();
  });
});
