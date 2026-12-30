import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { defineQuery, useApiQuery } from "./query";
import { applyQueryPolicy, CACHE, POLICY } from "./queryPolicy";

const setup = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  applyQueryPolicy(client);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
};

type Range = { from: string; to: string };

const rangeQuery = (fetch = vi.fn(async ({ from, to }: Range) => [from, to])) => ({
  fetch,
  definition: defineQuery({
    key: ({ from, to }: Range) => ["planning", from, to],
    fetch,
    ready: ({ from, to }) => from !== "" && to >= from,
  }),
});

describe("useApiQuery (el middleware)", () => {
  it("sin options pone los básicos: pide, y devuelve el dato entero", async () => {
    const { wrapper } = setup();
    const { definition, fetch } = rangeQuery();
    const { result } = renderHook(
      () => useApiQuery(definition, { from: "2026-12-22", to: "2026-12-23" }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetch).toHaveBeenCalledWith({ from: "2026-12-22", to: "2026-12-23" });
    expect(result.current.data).toEqual(["2026-12-22", "2026-12-23"]);
  });

  it("con options respeta select y enabled", async () => {
    const { wrapper } = setup();
    const { definition, fetch } = rangeQuery();
    const params = { from: "2026-12-22", to: "2026-12-23" };
    const off = renderHook(() => useApiQuery(definition, params, { enabled: false }), { wrapper });
    expect(off.result.current.fetchStatus).toBe("idle");
    expect(fetch).not.toHaveBeenCalled();

    const first = (data: string[]) => data[0];
    const on = renderHook(() => useApiQuery(definition, params, { select: first }), { wrapper });
    await waitFor(() => expect(on.result.current.data).toBe("2026-12-22"));
  });

  it("con params incompletos no pide aunque enabled sea true", () => {
    const { wrapper } = setup();
    const { definition, fetch } = rangeQuery();
    renderHook(() => useApiQuery(definition, { from: "", to: "" }, { enabled: true }), { wrapper });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("la caché la pone el QueryClient según el ámbito de la clave", async () => {
    const { client, wrapper } = setup();
    const { definition } = rangeQuery();
    const { result } = renderHook(
      () => useApiQuery(definition, { from: "2026-12-22", to: "2026-12-23" }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const cached = client
      .getQueryCache()
      .find({ queryKey: ["planning", "2026-12-22", "2026-12-23"] });
    expect(cached?.options).toMatchObject(CACHE.live);
  });
});

describe("POLICY", () => {
  it("cada ámbito tiene su regla en el QueryClient", () => {
    const { client } = setup();
    for (const [scope, rule] of Object.entries(POLICY)) {
      expect(client.getQueryDefaults([scope, "x"])).toMatchObject(rule);
    }
  });
});
