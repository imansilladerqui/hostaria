import { describe, expect, it } from "vitest";
import { WindowCounter } from "./windowCounter.js";

describe("contador por ventana", () => {
  it("cuenta dentro de la ventana y se reinicia al acabar", () => {
    let now = 0;
    const counter = new WindowCounter(1_000, () => now);
    counter.increment("ip:1");
    expect(counter.increment("ip:1")).toBe(2);
    expect(counter.remainingMs("ip:1")).toBe(1_000);
    now = 1_000;
    expect(counter.count("ip:1")).toBe(0);
    expect(counter.increment("ip:1")).toBe(1);
  });

  it("con miles de llaves, barre las caducadas: la memoria no crece sin fin", () => {
    let now = 0;
    const counter = new WindowCounter(1_000, () => now);
    for (let i = 0; i < 10_000; i++) counter.increment(`ip:${i}`);
    now = 2_000;
    counter.increment("ip:nueva");
    expect(counter.size).toBe(1);
  });
});
