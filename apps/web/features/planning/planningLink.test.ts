import { describe, expect, it } from "vitest";
import { planningHref, readPlanningLink, stayHref } from "./planningLink";

const ROOM = "8f2b1c3e-4a5d-4e6f-8a7b-9c0d1e2f3a4b";

describe("enlace al planning", () => {
  it("ida y vuelta: lo que se construye se lee igual", () => {
    const href = planningHref("2026-12-26", ROOM);
    expect(href).toBe(`/planning?day=2026-12-26&room=${ROOM}`);
    expect(readPlanningLink(href.split("?")[1] ?? "")).toEqual({ day: "2026-12-26", roomId: ROOM });
  });

  it("sin habitación, solo el día", () => {
    expect(planningHref("2026-12-26", null)).toBe("/planning?day=2026-12-26");
  });

  it("una estancia en curso abre hoy; una futura, el día que llega", () => {
    const stay = { checkIn: "2026-12-06", checkOut: "2026-12-25", roomId: ROOM };
    expect(stayHref(stay, "2026-12-22")).toBe(`/planning?day=2026-12-22&room=${ROOM}`);
    expect(stayHref({ ...stay, checkIn: "2026-12-28", checkOut: "2026-12-30" }, "2026-12-22")).toBe(
      `/planning?day=2026-12-28&room=${ROOM}`,
    );
  });

  it("ignora lo que viene mal escrito", () => {
    expect(readPlanningLink("?day=26-12-2026&room=101")).toEqual({ day: null, roomId: null });
    expect(readPlanningLink("")).toEqual({ day: null, roomId: null });
  });
});
