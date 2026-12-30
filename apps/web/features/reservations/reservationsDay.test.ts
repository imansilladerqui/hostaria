import type { Reservation } from "@hostaria/shared";
import { describe, expect, it } from "vitest";
import { todayLanes, upcomingDays } from "./reservationsDay";

const TODAY = "2026-12-22";
const make = (
  code: string,
  checkIn: string,
  checkOut: string,
  extra: Partial<Reservation> = {},
): Reservation =>
  ({
    id: code,
    code,
    guestName: code,
    checkIn,
    checkOut,
    status: "confirmed",
    roomId: "room",
    ...extra,
  }) as Reservation;

describe("todayLanes", () => {
  const list = [
    make("llega", "2026-12-22", "2026-12-25"),
    make("llega-sin", "2026-12-22", "2026-12-24", { roomId: null }),
    make("sigue", "2026-12-20", "2026-12-23", { status: "checked_in" }),
    make("sale", "2026-12-19", "2026-12-22", { status: "checked_in" }),
    make("cancelada", "2026-12-22", "2026-12-23", { status: "cancelled" }),
    make("futura", "2026-12-24", "2026-12-26"),
  ];

  it("reparte en llegan, alojados y salen, sin canceladas", () => {
    const lanes = todayLanes(list, TODAY);
    expect(lanes.arrivals.map((r) => r.code)).toEqual(["llega-sin", "llega"]);
    expect(lanes.staying.map((r) => r.code)).toEqual(["sigue"]);
    expect(lanes.departures.map((r) => r.code)).toEqual(["sale"]);
  });

  it("pone primero las llegadas sin habitación: son lo urgente", () => {
    expect(todayLanes(list, TODAY).arrivals[0]?.roomId).toBeNull();
  });
});

describe("upcomingDays", () => {
  it("da 6 días a partir de mañana con sus llegadas y salidas", () => {
    const days = upcomingDays(
      [make("a", "2026-12-23", "2026-12-25"), make("b", "2026-12-20", "2026-12-23")],
      TODAY,
    );
    expect(days).toHaveLength(6);
    expect(days[0]).toMatchObject({ date: "2026-12-23", arrivals: 1, departures: 1 });
    expect(days[2]).toMatchObject({ date: "2026-12-25", arrivals: 0, departures: 1 });
    expect(days[0]?.movements.map((m) => m.kind)).toEqual(["arrive", "leave"]);
  });
});
