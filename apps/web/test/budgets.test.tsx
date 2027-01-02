// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { describeEntry, type Entry } from "@/modules/activity/describe";
import { Budgets } from "@/modules/assistant/budgets";
import { set } from "./choose";
import { english } from "./english";
import { fakeApi } from "./server";

afterEach(cleanup);

describe("AI spending on screen", () => {
  it("lists every hotel and saves a new limit", async () => {
    const path = "PUT /api/assistant/budgets/h2";
    const sent = fakeApi({
      "GET /api/hotels": [
        { id: "h1", name: "Hotel Mar" },
        { id: "h2", name: "Hotel Sol" },
      ],
      "GET /api/assistant/budgets": {
        defaultUsd: 1,
        hotels: [{ hotelId: "h1", enabled: true, answers: 3, spentUsd: 0.0012, limitUsd: 2 }],
      },
      [path]: {},
    });
    render(<Budgets />);
    await screen.findByText("$0.0012");
    expect(screen.getByText("$1.00")).toBeDefined();
    fireEvent.click(screen.getByRole("switch", { name: "AI of Hotel Sol" }));
    await waitFor(() => expect(sent).toContainEqual({ call: path, body: { enabled: false } }));
    fireEvent.click(screen.getByRole("button", { name: "Change limit of Hotel Sol" }));
    set(screen.getByLabelText(/Dollars per month/), "3");
    fireEvent.click(screen.getByRole("button", { name: "Save limit" }));
    await waitFor(() => expect(sent).toContainEqual({ call: path, body: { limitUsd: "3" } }));
  });

  it("is told in the activity log", () => {
    const off = { action: "ai.switched", detail: { hotel: "Hotel Sol", item: "off" } };
    const entry = { action: "ai.limitChanged", detail: { hotel: "Hotel Mar", item: "$2.00" } };
    render(
      <>
        <p>{describeEntry(entry as unknown as Entry, english)}</p>
        <p>{describeEntry(off as unknown as Entry, english)}</p>
      </>,
    );
    expect(screen.getByText(/Turned the AI/)).toBeDefined();
    expect(screen.getByText(/Set the monthly AI limit/)).toBeDefined();
  });
});
