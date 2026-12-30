import type { DailyRate, Planning, RatePlan, Room } from "@hostaria/shared";
import { describe, expect, it } from "vitest";
import { summarizeAhead, summarizeInventory, summarizeRates, summarizeToday } from "./overview";

const planning: Planning = {
  from: "2026-12-21",
  to: "2026-12-24",
  roomTypes: [
    {
      id: "dbl",
      code: "DBL",
      name: "Doble",
      rooms: [
        { id: "101", number: "101", floor: 1 },
        { id: "102", number: "102", floor: 1 },
      ],
      free: [
        { date: "2026-12-22", free: 1 },
        { date: "2026-12-23", free: 0 },
        { date: "2026-12-24", free: 2 },
      ],
    },
    { id: "sui", code: "SUI", name: "Suite", rooms: [], free: [] },
  ],
  reservations: [
    {
      id: "a",
      code: "R-1",
      status: "confirmed",
      source: "direct",
      roomTypeId: "dbl",
      roomId: null,
      checkIn: "2026-12-22",
      checkOut: "2026-12-24",
      guestName: "Ana Vega",
      totalCents: 30_000,
    },
    {
      id: "b",
      code: "R-2",
      status: "checked_in",
      source: "booking",
      roomTypeId: "dbl",
      roomId: "102",
      checkIn: "2026-12-20",
      checkOut: "2026-12-22",
      guestName: "Luis Gil",
      totalCents: 18_000,
    },
    {
      id: "c",
      code: "R-3",
      status: "confirmed",
      source: "expedia",
      roomTypeId: "dbl",
      roomId: "101",
      checkIn: "2026-12-23",
      checkOut: "2026-12-24",
      guestName: "Eva Sanz",
      totalCents: 9_000,
    },
  ],
};

describe("hoy", () => {
  it("cuenta ocupación, llegadas, salidas y llegadas sin habitación", () => {
    expect(summarizeToday(planning, "2026-12-22")).toEqual({
      totalRooms: 2,
      occupied: 1,
      occupancy: 0.5,
      arrivals: 1,
      departures: 1,
      arrivalsWithoutRoom: 1,
    });
  });
});

describe("próximos días", () => {
  const ahead = summarizeAhead(planning, ["2026-12-22", "2026-12-23", "2026-12-24"]);

  it("media y noche más llena", () => {
    expect(ahead.averageOccupancy).toBeCloseTo(0.5);
    expect(ahead.peak).toMatchObject({ date: "2026-12-23", occupancy: 1 });
  });

  it("solo suma las reservas que llegan en el periodo", () => {
    expect(ahead.reservations).toBe(2);
    expect(ahead.revenueCents).toBe(39_000);
    expect(ahead.withoutRoom).toBe(1);
  });
});

describe("tarifas", () => {
  const plans: RatePlan[] = [
    {
      id: "flex",
      code: "FLEX",
      name: "Flexible",
      mealPlan: "room_only",
      cancellationPolicyId: "p",
      active: true,
    },
    {
      id: "old",
      code: "OLD",
      name: "Antiguo",
      mealPlan: "room_only",
      cancellationPolicyId: "p",
      active: false,
    },
  ] as RatePlan[];
  const rates: DailyRate[] = [
    { ratePlanId: "flex", roomTypeId: "dbl", date: "2026-12-22", amountCents: 9_000, minStay: 1 },
  ];

  it("cuenta las noches sin precio de los planes activos y de los tipos con habitaciones", () => {
    expect(
      summarizeRates({ planning, plans, rates, days: ["2026-12-22", "2026-12-23", "2026-12-24"] }),
    ).toEqual({
      activePlans: 1,
      missingNights: 2,
      firstMissing: "2026-12-23",
      gaps: [{ planCode: "FLEX", typeCode: "DBL", nights: 2 }],
    });
  });
});

describe("inventario", () => {
  it("separa activas, inactivas y sin planta", () => {
    const rooms: Room[] = [
      { id: "101", roomTypeId: "dbl", number: "101", floor: 1, active: true },
      { id: "102", roomTypeId: "dbl", number: "102", floor: 1, active: true },
      { id: "201", roomTypeId: "dbl", number: "201", floor: 2, active: false },
      { id: "B1", roomTypeId: "dbl", number: "B1", floor: null, active: true },
    ];
    expect(summarizeInventory(planning, rooms)).toEqual({
      rooms: 3,
      inactiveRooms: 1,
      types: 2,
      floors: 1,
      roomsWithoutFloor: 1,
    });
  });
});
