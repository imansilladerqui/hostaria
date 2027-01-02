// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Bars, Metric } from "../src/metrics.js";

afterEach(cleanup);

describe("metrics", () => {
  it("says the figure, how it moved and its history", () => {
    render(
      <Metric label="New guests" value={4} change="1 more than yesterday" trend="up">
        <Bars
          label="New guests by day"
          items={[
            { label: "1 Mar", value: 0 },
            { label: "2 Mar", value: 4 },
          ]}
        />
      </Metric>,
    );
    expect(screen.getByRole("region", { name: "New guests" }).textContent).toContain("1 more");
    expect(screen.getByRole("table", { name: "New guests by day" }).textContent).toContain(
      "2 Mar4",
    );
    expect(screen.getByTitle("2 Mar: 4")).toBeDefined();
  });
});
