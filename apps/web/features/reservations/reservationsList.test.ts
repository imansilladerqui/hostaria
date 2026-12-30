import type { Reservation } from "@hostaria/shared";
import { describe, expect, it } from "vitest";
import { filterReservations } from "./reservationsList";

const make = (code: string, guestName: string, status: Reservation["status"]) =>
  ({ id: code, code, guestName, status, guestEmail: null, externalRef: null }) as Reservation;

const list = [
  make("R-0001", "Laura Gómez", "confirmed"),
  make("R-0002", "Javier López", "checked_in"),
  make("R-0003", "Ana Ruiz", "cancelled"),
];

describe("filterReservations", () => {
  it("«en curso» quita canceladas y salidas", () => {
    expect(filterReservations(list, "", "open").map((r) => r.code)).toEqual(["R-0001", "R-0002"]);
  });

  it("busca sin tildes ni mayúsculas, por nombre o código", () => {
    expect(filterReservations(list, "gomez", "all").map((r) => r.code)).toEqual(["R-0001"]);
    expect(filterReservations(list, "r-0003", "all").map((r) => r.code)).toEqual(["R-0003"]);
  });

  it("filtra por un estado concreto", () => {
    expect(filterReservations(list, "", "cancelled").map((r) => r.code)).toEqual(["R-0003"]);
  });
});
