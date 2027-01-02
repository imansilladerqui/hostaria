// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DayStrip, Floor, RoomTile, Stats } from "../src/planning.js";

afterEach(cleanup);

const day = (date: string, occupancy: number, free: number) => ({
  date,
  label: date.slice(8),
  longLabel: date,
  weekend: false,
  occupancy,
  free,
});

describe("planning pieces", () => {
  it("picks a day, moves a week and goes back to today", () => {
    const [select, previous, next] = [vi.fn(), vi.fn(), vi.fn()];
    render(
      <DayStrip
        title="March"
        days={[day("2027-03-01", 1, 0), day("2027-03-02", 0.5, 1)]}
        selected="2027-03-02"
        today="2027-03-01"
        onSelect={select}
        onPrevious={previous}
        onNext={next}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "2027-03-01, 0 rooms free" }));
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    fireEvent.click(screen.getByRole("button", { name: "Week before" }));
    fireEvent.click(screen.getByRole("button", { name: "Week after" }));
    expect(select.mock.calls).toEqual([["2027-03-01"], ["2027-03-01"]]);
    expect(previous).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledOnce();
  });

  it("names a room by what happens in it, and says when a stay can move there", () => {
    const pick = vi.fn();
    render(
      <Floor label="1" taken={1} total={2}>
        <RoomTile
          number="101"
          category="Double"
          kind="stay"
          guest="Ana"
          strip={[true]}
          onClick={pick}
        />
        <RoomTile
          number="102"
          category="Double"
          kind="free"
          target
          strip={[false]}
          onClick={pick}
        />
      </Floor>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Room 101, Double, Staying, Ana" }));
    fireEvent.click(screen.getByRole("button", { name: "Room 102, Double, can move here" }));
    expect(pick).toHaveBeenCalledTimes(2);
  });

  it("shows each figure with its name", () => {
    render(<Stats label="The day" items={[{ label: "arrive", value: 3, tone: "action" }]} />);
    expect(screen.getByText("3").parentElement?.textContent).toBe("arrive3");
  });
});
