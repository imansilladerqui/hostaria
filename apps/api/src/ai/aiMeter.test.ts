import { describe, expect, it } from "vitest";
import { costMicros, metered, recordUsage } from "./aiMeter.js";

describe("lo que cuesta cada llamada a la IA", () => {
  it("cobra entrada, salida y caché a su precio", () => {
    expect(costMicros({ input_tokens: 10_000, output_tokens: 1_000 })).toBe(1_500);
    expect(
      costMicros({
        input_tokens: 0,
        output_tokens: 0,
        cache_creation_input_tokens: 8_000,
        cache_read_input_tokens: 10_000,
      }),
    ).toBe(1_100);
  });

  it("con más de 100.000 tokens de entrada, contando la caché, sube el precio", () => {
    expect(
      costMicros({ input_tokens: 1_000, output_tokens: 0, cache_read_input_tokens: 100_000 }),
    ).toBe(5_500);
  });

  it("dos tareas a la vez no mezclan sus cuentas", async () => {
    const run = async (tally: { micros: number }, calls: number) =>
      metered(tally, async () => {
        for (let call = 0; call < calls; call += 1) {
          await Promise.resolve();
          recordUsage({ input_tokens: 1_000, output_tokens: 0 });
        }
      });
    const [one, two] = [{ micros: 0 }, { micros: 0 }];
    await Promise.all([run(one, 1), run(two, 3)]);
    expect([one.micros, two.micros]).toEqual([100, 300]);
  });
});
