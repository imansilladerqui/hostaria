import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
const TYPE = "00000000-0000-4000-8000-000000000001";
const PLAN = "00000000-0000-4000-8000-0000000000aa";

vi.mock("./useNewReservationQuery", () => ({
  useRoomTypesQuery: () => ({
    isPending: false,
    data: [
      {
        id: TYPE,
        code: "DBL",
        name: "Doble",
        description: "",
        baseOccupancy: 2,
        maxOccupancy: 2,
        sortOrder: 0,
        active: true,
      },
    ],
  }),
  useRatePlansQuery: () => ({
    isPending: false,
    data: [
      {
        id: PLAN,
        code: "FLEX",
        name: "Flexible",
        mealPlan: "room_only",
        cancellationPolicyId: PLAN,
        active: true,
      },
    ],
  }),
  useRoomsQuery: () => ({ isPending: false, data: [] }),
  useStayRatesQuery: () => ({
    isFetching: false,
    data: [
      { ratePlanId: PLAN, roomTypeId: TYPE, date: "2027-03-10", amountCents: 10000, minStay: 1 },
      { ratePlanId: PLAN, roomTypeId: TYPE, date: "2027-03-11", amountCents: 12000, minStay: 1 },
    ],
  }),
  useCreateReservation: () => ({ mutate, isPending: false }),
}));

const { useNewReservation } = await import("./useNewReservation");
const start = { checkIn: "2027-03-10", checkOut: "2027-03-12" };

beforeEach(() => mutate.mockClear());

describe("useNewReservation", () => {
  it("elige solo lo que tiene una única opción y enseña el precio", () => {
    const { result } = renderHook(() => useNewReservation({ start, onCreated: vi.fn() }));
    expect(result.current.values).toMatchObject({ roomTypeId: TYPE, ratePlanId: PLAN });
    expect(result.current.quote?.total).toMatch(/220,00/);
    expect(result.current.nights).toBe(2);
  });

  it("no envía con errores y los enseña solo tras intentar guardar", () => {
    const { result } = renderHook(() => useNewReservation({ start, onCreated: vi.fn() }));
    expect(result.current.errors).toEqual({});
    act(() => {
      result.current.submit();
    });
    expect(result.current.errors.guestName).toBe("Escribe el nombre del huésped (mínimo 2 letras)");
    expect(mutate).not.toHaveBeenCalled();
  });

  it("no envía si no caben", () => {
    const { result } = renderHook(() => useNewReservation({ start, onCreated: vi.fn() }));
    act(() => result.current.set("guestName", "Ada Lovelace"));
    act(() => result.current.set("adults", 3));
    expect(result.current.blocker).toBe("Ese tipo admite como mucho 2 personas");
    act(() => {
      result.current.submit();
    });
    expect(mutate).not.toHaveBeenCalled();
  });

  it("envía el cuerpo validado y avisa al crear", () => {
    const onCreated = vi.fn();
    const { result } = renderHook(() => useNewReservation({ start, onCreated }));
    act(() => result.current.set("guestName", "Ada Lovelace"));
    act(() => {
      result.current.submit();
    });
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        roomTypeId: TYPE,
        ratePlanId: PLAN,
        guestName: "Ada Lovelace",
        roomId: null,
        checkIn: "2027-03-10",
      }),
      expect.anything(),
    );
    mutate.mock.calls[0]?.[1].onSuccess({ id: "nueva" });
    expect(onCreated).toHaveBeenCalledWith("nueva");
  });
});
