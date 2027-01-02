import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CategoriesPage from "@/app/hotels/[id]/categories/page";
import PricesPage from "@/app/hotels/[id]/prices/page";
import RoomsPage from "@/app/hotels/[id]/rooms/page";
import { describeEntry, type Entry } from "@/modules/activity/describe";
import { Proposals } from "@/modules/activity/proposals";
import { set } from "./choose";
import { english } from "./english";
import { fakeApi } from "./server";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/hotels/h1/rooms",
  useParams: () => ({ id: "h1" }),
}));

const USER = { id: "1", name: "Jane", email: "jane@example.com", isAdmin: true };
const INVENTORY = {
  name: "Hotel Mar",
  currency: "EUR",
  canManage: true,
  categories: [{ id: "c1", name: "Double", price: 90 }],
  rooms: [
    { id: "r1", number: "101", categoryId: "c1", price: null, floor: null },
    { id: "r2", number: "102", categoryId: "c1", price: 120, floor: null },
  ],
};
const BASE = "/api/hotels/h1";

const open = async (Page: () => React.ReactNode, over: object = {}) => {
  const sent = fakeApi({
    "GET /api/me": USER,
    [`GET ${BASE}/inventory`]: { ...INVENTORY, ...over },
  });
  render(<Page />);
  await screen.findByRole("heading", { name: "Hotel Mar" });
  return sent;
};
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const last = (name: string) =>
  fireEvent.click(screen.getAllByRole("button", { name }).at(-1) as HTMLElement);
const fill = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const called = (sent: { call: string; body: unknown }[], call: string, body?: unknown) =>
  waitFor(() => expect(sent).toContainEqual({ call, body }));

beforeEach(() => vi.clearAllMocks());

describe("when something is missing or refused", () => {
  it("says why inside the modal", async () => {
    await open(CategoriesPage);
    click("Add category");
    fill("Name", "Double");
    fakeApi({
      "GET /api/me": USER,
      [`GET ${BASE}/inventory`]: INVENTORY,
      [`POST ${BASE}/categories`]: Response.json(
        { message: "Double already exists in this hotel" },
        { status: 409 },
      ),
    });
    last("Add category");
    expect(await screen.findByText("Double already exists in this hotel")).toBeDefined();
  });

  it("asks for a category before rooms, and shows a price not set", async () => {
    await open(RoomsPage, { categories: [], rooms: [] });
    expect(screen.getByText("Add a category first.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Add room" })).toBeNull();
  });

  it("lets reception read prices and categories", async () => {
    const unset = [{ id: "c1", name: "Double", price: null }];
    await open(PricesPage, { canManage: false, categories: unset });
    expect(screen.getByText("Not set")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Set the price of Double" })).toBeNull();
  });
});

describe("with several hotels", () => {
  it("changes hotel from its settings, staying on the same section", async () => {
    fakeApi({
      "GET /api/me": USER,
      "GET /api/hotels": [
        { id: "h1", name: "Hotel Mar" },
        { id: "h2", name: "Hotel Sol" },
      ],
      [`GET ${BASE}/inventory`]: INVENTORY,
    });
    render(<CategoriesPage />);
    set(await screen.findByRole("combobox", { name: "Hotel" }), "h2");
    expect(push).toHaveBeenCalledWith("/hotels/h2/rooms");
  });
});

describe("rooms", () => {
  it("shows each price, and adds, changes and removes rooms", async () => {
    const sent = await open(RoomsPage);
    expect(screen.getByText("€90.00")).toBeDefined();
    expect(screen.getByText("Own price")).toBeDefined();
    click("Add room");
    fill("Number", "103");
    last("Add room");
    await called(sent, `POST ${BASE}/rooms`, {
      number: "103",
      categoryId: "c1",
      price: null,
      floor: null,
    });
    click("Edit room 102");
    fill(/Own price/, "130");
    click("Save room");
    await called(sent, `PATCH ${BASE}/rooms/r2`, {
      number: "102",
      categoryId: "c1",
      price: 130,
      floor: null,
    });
    click("Remove room 101");
    click("Remove room");
    await called(sent, `DELETE ${BASE}/rooms/r1`, undefined);
  });

  it("only shows them to reception", async () => {
    await open(RoomsPage, { canManage: false });
    expect(screen.queryByRole("button", { name: "Add room" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit room 101" })).toBeNull();
  });
});

describe("categories and prices", () => {
  it("adds, changes and removes a category", async () => {
    const sent = await open(CategoriesPage);
    click("Add category");
    fill("Name", "Suite");
    fill("Rooms", "3");
    last("Add category");
    await called(sent, `POST ${BASE}/categories`, { name: "Suite", rooms: 3 });
    click("Edit Double");
    fill("Name", "Twin");
    click("Save category");
    await called(sent, `PATCH ${BASE}/categories/c1`, { name: "Twin" });
    click("Remove Double");
    click("Remove category");
    await called(sent, `DELETE ${BASE}/categories/c1`, undefined);
  });

  it("sets the default price", async () => {
    const sent = await open(PricesPage);
    click("Set the price of Double");
    fill(/Price per night \(EUR\)/, "95.5");
    click("Save price");
    await called(sent, `PUT ${BASE}/categories/c1/price`, { price: 95.5 });
  });
});

describe("what was done and proposed", () => {
  it("is told in words", () => {
    const detail = { item: "Double", hotel: "Hotel Mar", price: "90 EUR" };
    const actions = [
      "category.created",
      "category.updated",
      "category.removed",
      "room.created",
      "room.updated",
      "room.removed",
      "price.changed",
    ];
    for (const action of actions) {
      const { container, unmount } = render(
        <p>{describeEntry({ action, detail } as unknown as Entry, english)}</p>,
      );
      expect(container.textContent).toMatch(/Double at Hotel Mar/);
      unmount();
    }
  });

  it("shows a proposed price before it is confirmed", () => {
    const payload = { hotel: "Hotel Mar", category: "Double", currency: "EUR" };
    const proposal = (id: string, price: string) => ({
      id,
      clientName: "Claude",
      kind: "set_category_price",
      payload: { ...payload, price },
    });
    render(
      <Proposals
        proposals={[proposal("a", "75"), proposal("b", "")]}
        currentName="Jane"
        onDecide={() => {}}
      />,
    );
    expect(screen.getByText("Double: 75 EUR per night")).toBeDefined();
    expect(screen.getByText("Double: no price")).toBeDefined();
  });
});
