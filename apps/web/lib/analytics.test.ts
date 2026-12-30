import { afterEach, describe, expect, it, vi } from "vitest";

describe("analítica", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    delete window.dataLayer;
  });

  it("sin contenedor de GTM no mide nada", async () => {
    const { track } = await import("./analytics");
    track({ event: "action", action: "check_in" });
    expect(window.dataLayer).toBeUndefined();
  });

  it("con contenedor empuja el evento al dataLayer", async () => {
    vi.stubEnv("NEXT_PUBLIC_GTM_ID", "GTM-TEST");
    const { track } = await import("./analytics");
    track({ event: "action", action: "check_in" });
    expect(window.dataLayer).toEqual([{ event: "action", action: "check_in" }]);
  });

  it("quita los IDs de las rutas", async () => {
    const { pageForAnalytics } = await import("./analytics");
    expect(pageForAnalytics("/reservas/1ea55580-5162-433a-869a-c822f73ec717")).toBe(
      "/reservas/[id]",
    );
    expect(pageForAnalytics("/planning")).toBe("/planning");
  });
});
