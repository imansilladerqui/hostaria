// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ImportPage from "@/app/hotels/[id]/import/page";
import { set } from "./choose";
import { fakeApi } from "./server";

vi.mock("next/navigation", () => ({
  usePathname: () => "/hotels/h1/import",
  useParams: () => ({ id: "h1" }),
  useRouter: () => ({ push: vi.fn() }),
}));

afterEach(cleanup);

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const base = "/api/hotels/h1/imports";
const DONE = {
  id: "i1",
  fileName: "rooms.csv",
  kind: "rooms",
  actorName: "Jane",
  added: { rooms: ["101"], guests: [] },
  createdAt: "2027-01-02T10:00:00Z",
};
const api = (more: Record<string, unknown>, imports: unknown[] = []) =>
  fakeApi({
    "GET /api/me": { id: "1", name: "Jane", email: "jane@example.com" },
    "GET /api/hotels": [{ id: "h1", name: "Hotel Mar", role: "manager" }],
    [`GET ${base}`]: { name: "Hotel Mar", imports },
    ...more,
  });

const choose = (content: string) => {
  const picked = new File([content], "guests.csv", { type: "text/csv" });
  picked.arrayBuffer = async () => new TextEncoder().encode(content).buffer as ArrayBuffer;
  fireEvent.change(screen.getByLabelText("CSV file, up to 200 rows"), {
    target: { files: [picked] },
  });
};

describe("importing", () => {
  it("suggests the columns, shows what it would add and imports it", async () => {
    const sent = api({
      [`POST ${base}/suggest`]: { columns: ["Guest"], kind: "guests", mapping: {}, by: "ai" },
      [`POST ${base}/preview`]: { total: 1, problems: [], added: { guests: ["Ana"] } },
      [`POST ${base}`]: { guests: ["Ana"] },
    });
    render(<ImportPage />);
    await screen.findByText("Nothing imported yet.");
    click("Import a file");
    choose("Guest\nAna\n");
    await screen.findByText(/without reading your data/);
    set(screen.getByLabelText("Name"), "Guest");
    click("Check the file");
    await screen.findByText("1 guests");
    click("Import");
    const body = {
      fileName: "guests.csv",
      content: "Guest\nAna\n",
      kind: "guests",
      mapping: { name: "Guest" },
    };
    await waitFor(() => expect(sent).toContainEqual({ call: `POST ${base}`, body }));
  });

  it("says what is wrong in the file", async () => {
    api({
      [`POST ${base}/suggest`]: {
        columns: ["Guest"],
        kind: "guests",
        mapping: { name: "Guest" },
        by: "names",
      },
      [`POST ${base}/preview`]: { total: 1, problems: ["Line 2. name: Required"], added: null },
    });
    render(<ImportPage />);
    await screen.findByText("Nothing imported yet.");
    click("Import your first file");
    choose("Guest\n\n");
    const check = screen.getByRole("button", { name: "Check the file" });
    await waitFor(() => expect(check.hasAttribute("disabled")).toBe(false));
    fireEvent.click(check);
    await screen.findByText("Line 2. name: Required");
    expect(screen.queryByRole("button", { name: "Import" })).toBeNull();
  });

  it("shows what each import brought, and when its file is gone", async () => {
    api({ [`GET ${base}/i1`]: { added: DONE.added, content: null } }, [DONE]);
    render(<ImportPage />);
    await screen.findByText("1 rooms");
    click(`See what rooms.csv of ${new Date(DONE.createdAt).toLocaleString("en-GB")} brought`);
    await screen.findByText(/The file was removed/);
    expect(screen.getByText("101")).toBeDefined();
  });
});
