import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Loading } from "./loading";

describe("Loading", () => {
  it("anuncia la carga a los lectores de pantalla y la marca es solo decoración", () => {
    render(<Loading label="Cargando reservas" />);
    const status = screen.getByRole("status");
    expect(status.contains(screen.getByText("Cargando reservas"))).toBe(true);
    // El logotipo es decoración: no se lee «hostar.ia» en cada carga.
    expect(screen.getByText("hostar.ia").closest("[aria-hidden='true']")).not.toBeNull();
  });
});
