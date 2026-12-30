import { describe, expect, it } from "vitest";
import { MARGIN, type Placement, placeCard } from "./tourPlacement";

const VIEWPORT = { width: 1280, height: 800 };
const CARD = { width: 360, height: 300 };

const insideViewport = (placement: Placement) =>
  placement.top >= MARGIN &&
  placement.left >= MARGIN &&
  placement.top + CARD.height <= VIEWPORT.height - MARGIN &&
  placement.left + CARD.width <= VIEWPORT.width - MARGIN;

describe("placeCard", () => {
  it("va debajo de una zona pequeña de arriba", () => {
    const placement = placeCard({ top: 100, left: 300, width: 300, height: 50 }, CARD, VIEWPORT);
    expect(placement).toMatchObject({ side: "below", top: 162, left: 300 });
  });

  it("va encima si abajo no cabe", () => {
    const placement = placeCard({ top: 600, left: 300, width: 300, height: 150 }, CARD, VIEWPORT);
    expect(placement.side).toBe("above");
    expect(insideViewport(placement)).toBe(true);
  });

  it("a un lado si la zona ocupa casi todo el alto", () => {
    const placement = placeCard({ top: 40, left: 240, width: 500, height: 720 }, CARD, VIEWPORT);
    expect(placement.side).toBe("right");
    expect(insideViewport(placement)).toBe(true);
  });

  it("dentro de la zona si es más grande que la pantalla (el caso de los carriles de Reservas)", () => {
    const placement = placeCard(
      { top: -200, left: 240, width: 1040, height: 1600 },
      CARD,
      VIEWPORT,
    );
    expect(placement.side).toBe("inside");
    expect(insideViewport(placement)).toBe(true);
  });

  it("centrada si el paso no señala nada", () => {
    expect(placeCard(null, CARD, VIEWPORT)).toMatchObject({ side: "center", left: 460, top: 250 });
  });

  it("en una pantalla más baja que la tarjeta, al menos empieza dentro", () => {
    const placement = placeCard({ top: 0, left: 0, width: 400, height: 400 }, CARD, {
      width: 1280,
      height: 280,
    });
    expect(placement.top).toBe(MARGIN);
  });
});
