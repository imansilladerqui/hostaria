import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  OVERVIEW_TOUR,
  PLANNING_TOUR,
  RATES_TOUR,
  RESERVATION_TOUR,
  RESERVATIONS_TOUR,
  stepsFor,
  type TourStep,
} from "./tourSteps";

/**
 * Un paso que señala una zona inexistente se queda centrado sin iluminar nada: pasa
 * en silencio si alguien renombra un atributo. Este test lo detecta en cada tour.
 */
const sourceOf = (feature: string) => {
  const dir = join(import.meta.dirname, `../${feature}/components`);
  return readdirSync(dir)
    .map((file) => readFileSync(join(dir, file), "utf8"))
    .join("\n");
};

const targets = (steps: TourStep[]) =>
  steps.filter((step) => step.target).map((step) => step.target as string);

describe.each([
  ["overview", OVERVIEW_TOUR],
  ["planning", PLANNING_TOUR],
  ["rates", RATES_TOUR],
  ["reservations", RESERVATION_TOUR],
  ["reservations", RESERVATIONS_TOUR],
] as const)("pasos del tour de %s", (feature, steps) => {
  const source = sourceOf(feature);
  it.each(targets(steps))("la zona «%s» existe en la pantalla", (target) => {
    expect(source).toMatch(new RegExp(`data-tour=(?:"${target}"|\\{[^}]*"${target}")`));
  });
});

describe("stepsFor", () => {
  it("quita los pasos de edición a quien solo puede mirar", () => {
    expect(stepsFor(RATES_TOUR, false).some((step) => step.editorsOnly)).toBe(false);
    expect(stepsFor(RATES_TOUR, true)).toHaveLength(RATES_TOUR.length);
  });
});
