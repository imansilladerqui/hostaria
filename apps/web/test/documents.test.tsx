// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DocumentsPage from "@/app/hotels/[id]/documents/page";
import { describeEntry, type Entry } from "@/modules/activity/describe";
import { set } from "./choose";
import { english } from "./english";
import { fakeApi } from "./server";

vi.mock("next/navigation", () => ({
  usePathname: () => "/hotels/h1/documents",
  useParams: () => ({ id: "h1" }),
  useRouter: () => ({ push: vi.fn() }),
}));

afterEach(cleanup);

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const fill = (label: string, value: string) => set(screen.getByLabelText(label), value);

describe("the documents of a hotel", () => {
  it("adds, changes and removes one", async () => {
    const base = "/api/hotels/h1/documents";
    const sent = fakeApi({
      "GET /api/me": { id: "1", name: "Jane", email: "jane@example.com" },
      "GET /api/hotels": [{ id: "h1", name: "Hotel Mar", role: "manager" }],
      [`GET ${base}`]: {
        name: "Hotel Mar",
        documents: [{ id: "d1", title: "Breakfast", content: "From 8 to 10.", forGuests: true }],
      },
    });
    render(<DocumentsPage />);
    await screen.findByText("From 8 to 10.");
    const called = (call: string, body?: unknown) =>
      waitFor(() => expect(sent).toContainEqual({ call, body }));

    click("Add document");
    fill("Title", "Parking");
    fill("Content", "Free.");
    click("Save document");
    await called(`POST ${base}`, { title: "Parking", content: "Free.", forGuests: false });

    await waitFor(() => click("Edit Breakfast"));
    fill("Content", "From 7.");
    fireEvent.click(screen.getByRole("switch", { name: "Guests can read it" }));
    click("Save document");
    await called(`PATCH ${base}/d1`, { title: "Breakfast", content: "From 7.", forGuests: false });

    await waitFor(() => click("Remove Breakfast"));
    click("Remove document");
    await called(`DELETE ${base}/d1`, undefined);
  });

  it("is told in the activity log", () => {
    const entry = (action: string) =>
      ({ action, detail: { hotel: "Hotel Mar", item: "Parking" } }) as unknown as Entry;
    render(
      <>
        <p>{describeEntry(entry("document.saved"), english)}</p>
        <p>{describeEntry(entry("document.removed"), english)}</p>
      </>,
    );
    expect(screen.getByText(/Saved the document/)).toBeDefined();
    expect(screen.getByText(/Removed the document/)).toBeDefined();
  });
});
