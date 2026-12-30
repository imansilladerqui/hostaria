/**
 * Dónde va la tarjeta del tutorial, en funciones puras (sin DOM): así se prueba con números.
 *
 * Regla: la tarjeta SIEMPRE cabe entera en la pantalla. Se prueba, en orden, debajo de la
 * zona, encima, a la derecha y a la izquierda. Si la zona es más grande que la pantalla
 * (los carriles de Reservas, el calendario de Tarifas), ningún lado cabe: entonces va
 * dentro de la zona visible, abajo a la derecha, tapando lo menos posible.
 */
type Box = { top: number; left: number; width: number; height: number };
type Size = { width: number; height: number };
export type Placement = {
  top: number;
  left: number;
  side: "below" | "above" | "right" | "left" | "inside" | "center";
};

export const MARGIN = 16;
const GAP = 12;

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

export const placeCard = (target: Box | null, card: Size, viewport: Size): Placement => {
  const maxLeft = viewport.width - card.width - MARGIN;
  const maxTop = viewport.height - card.height - MARGIN;
  if (!target) {
    return {
      side: "center",
      left: clamp((viewport.width - card.width) / 2, MARGIN, maxLeft),
      top: clamp((viewport.height - card.height) / 2, MARGIN, maxTop),
    };
  }
  // Solo cuenta la parte de la zona que se ve: la que se sale de la pantalla no deja hueco.
  const top = Math.max(target.top, 0);
  const bottom = Math.min(target.top + target.height, viewport.height);
  const left = Math.max(target.left, 0);
  const right = Math.min(target.left + target.width, viewport.width);
  const alignedLeft = clamp(left, MARGIN, maxLeft);
  const alignedTop = clamp(top, MARGIN, maxTop);

  if (viewport.height - bottom - GAP - MARGIN >= card.height)
    return { side: "below", top: bottom + GAP, left: alignedLeft };
  if (top - GAP - MARGIN >= card.height)
    return { side: "above", top: top - GAP - card.height, left: alignedLeft };
  if (viewport.width - right - GAP - MARGIN >= card.width)
    return { side: "right", top: alignedTop, left: right + GAP };
  if (left - GAP - MARGIN >= card.width)
    return { side: "left", top: alignedTop, left: left - GAP - card.width };
  return {
    side: "inside",
    top: clamp(bottom - card.height - MARGIN, MARGIN, maxTop),
    left: clamp(right - card.width - MARGIN, MARGIN, maxLeft),
  };
};
