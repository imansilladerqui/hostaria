// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { filled, opened } from "@/modules/assistant/openForm";

const screenWith = (fields: Record<string, string>) => {
  const holder = document.createElement("div");
  holder.innerHTML = `<form>${Object.entries(fields)
    .map(([name, value]) => `<input name="${name}" value="${value}">`)
    .join("")}</form>`;
  return holder;
};

describe("a form already on the screen", () => {
  const checkIn = { kind: "checkIn", bookingId: "b1" } as const;

  it("is named to the server without what is typed in it", () => {
    expect(opened({ ...checkIn, document: "X1" })).toEqual(checkIn);
    expect(opened({ kind: "booking", email: "a@example.com" })).toEqual({ kind: "booking" });
  });

  it("takes what the chat adds and keeps the rest", () => {
    const typed = screenWith({ email: "typed@example.com", phone: "600", country: "" });
    expect(filled(checkIn, { ...checkIn, phone: "700", country: "Spain" }, typed)).toEqual({
      ...checkIn,
      email: "typed@example.com",
      phone: "700",
      country: "Spain",
    });
  });

  it("is replaced by a form for something else", () => {
    const typed = screenWith({ email: "typed@example.com" });
    const other = { kind: "checkIn", bookingId: "b2" } as const;
    expect(filled(checkIn, other, typed)).toBe(other);
    expect(filled({ kind: "booking" }, checkIn, typed)).toBe(checkIn);
    expect(filled(undefined, checkIn, null)).toBe(checkIn);
  });

  it("lets a guest or room said in the chat win over the chosen one", () => {
    const typed = screenWith({ name: "Typed", guestId: "g1", roomId: "r1", price: "90" });
    const booking = { kind: "booking" } as const;
    expect(filled(booking, booking, typed)).toEqual({
      ...booking,
      guest: "Typed",
      guestId: "g1",
      roomId: "r1",
      price: "90",
    });
    expect(filled(booking, { ...booking, guest: "Said", room: "102" }, typed)).toEqual({
      ...booking,
      guest: "Said",
      room: "102",
    });
  });
});
