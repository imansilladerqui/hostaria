// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { type Column, Table } from "../src/table.js";

type Stay = { id: string; guest: string; room: number; status: string; arrival: Date };

const STAYS: Stay[] = [
  { id: "1", guest: "Mara", room: 12, status: "In", arrival: new Date(2026, 0, 10, 15) },
  { id: "2", guest: "Ana", room: 3, status: "Due", arrival: new Date(2026, 0, 12, 23) },
  { id: "3", guest: "Rui", room: 101, status: "In", arrival: new Date(2026, 0, 8, 9) },
];

const COLUMNS: Column<Stay>[] = [
  { key: "guest", header: "Guest", value: (s) => s.guest, sortable: true, filter: "text" },
  { key: "room", header: "Room", value: (s) => s.room, sortable: true, filter: "range" },
  { key: "status", header: "Status", value: (s) => s.status, filter: "select" },
  {
    key: "arrival",
    header: "Arrival",
    value: (s) => s.arrival,
    render: (s) => s.arrival.getDate(),
    filter: "range",
  },
];

const table = (props: { rows?: Stay[]; pageSize?: number } = {}) => (
  <Table caption="Stays" columns={COLUMNS} rows={STAYS} rowKey={(s) => s.id} {...props} />
);
const guests = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelector("td")?.textContent);
const type = (label: string, value: string) => {
  const field = screen.getByLabelText(label);
  if (field.getAttribute("role") !== "combobox") {
    fireEvent.change(field, { target: { value } });
    return;
  }
  fireEvent.click(field);
  fireEvent.click(document.querySelector(`[role="option"][data-value="${value}"]`) as Element);
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

afterEach(cleanup);

describe("Table", () => {
  it("sorts up, down and back, comparing numbers as numbers", () => {
    render(table());
    click(/Room/);
    expect(guests()).toEqual(["Ana", "Mara", "Rui"]);
    click(/Room/);
    expect(guests()).toEqual(["Rui", "Mara", "Ana"]);
    click(/Room/);
    expect(guests()).toEqual(["Mara", "Ana", "Rui"]);
  });

  it("filters by text, value, number range and whole days", () => {
    render(table());
    type("Filter by guest", " a ");
    expect(guests()).toEqual(["Mara", "Ana"]);
    type("Filter by status", "Due");
    expect(guests()).toEqual(["Ana"]);
    type("Filter by guest", "");
    type("Filter by status", "");
    type("Room from", "4");
    type("Room to", "50");
    expect(guests()).toEqual(["Mara"]);
    type("Room from", "");
    type("Room to", "");
    type("Arrival from", "2026-01-10");
    type("Arrival to", "2026-01-12");
    expect(guests()).toEqual(["Mara", "Ana"]);
    type("Filter by guest", "nobody");
    expect(screen.getByText("No rows match the filters.")).toBeDefined();
  });

  it("splits long lists into pages, and stays on a page that exists", async () => {
    const view = render(table({ pageSize: 2 }));
    expect(guests()).toEqual(["Mara", "Ana"]);
    click("Next");
    expect(guests()).toEqual(["Rui"]);
    expect(screen.getByText("3–3 of 3")).toBeDefined();
    view.rerender(table({ pageSize: 2, rows: STAYS.slice(0, 2) }));
    await waitFor(() => expect(guests()).toEqual(["Mara", "Ana"]), { timeout: 2000 });
    view.rerender(table());
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("says when there is nothing", () => {
    render(table({ rows: [] }));
    expect(screen.getByText("Nothing here yet.")).toBeDefined();
  });
});

describe("a removed row", () => {
  it("stays a moment while it dissolves, out of reach, and then goes", async () => {
    const { rerender } = render(table());
    rerender(table({ rows: STAYS.slice(1) }));
    const leaving = screen.getByText("Mara").closest("tr");
    expect(leaving?.className).toContain("animate-dissolve");
    expect(leaving?.hasAttribute("inert")).toBe(true);
    await waitFor(() => expect(screen.queryByText("Mara")).toBeNull(), { timeout: 2000 });
  });
});

describe("an empty table, and one reached from a search", () => {
  it("offers what to do about being empty", () => {
    render(
      <Table
        caption="Stays"
        columns={COLUMNS}
        rows={[]}
        rowKey={(s) => s.id}
        emptyAction={<button type="button">Add stay</button>}
      />,
    );
    expect(screen.getByRole("button", { name: "Add stay" })).toBeDefined();
  });

  it("starts with the filter it is given, and each value says its column", () => {
    render(
      <Table
        caption="Stays"
        columns={COLUMNS}
        rows={STAYS}
        rowKey={(s) => s.id}
        initialFilters={{ guest: "Ana" }}
      />,
    );
    expect(guests()).toEqual(["Ana"]);
    expect(screen.getByText("Ana").closest("td")?.dataset.label).toBe("Guest");
  });
});
