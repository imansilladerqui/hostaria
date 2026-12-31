import { vi } from "vitest";

/** Stands in for the API: answers by "METHOD path" and remembers what was sent. */
export const fakeApi = (routes: Record<string, unknown>) => {
  const sent: { call: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const call = `${init.method} ${url}`;
    sent.push({ call, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const answer = routes[call];
    if (answer instanceof Response) return answer.clone();
    if (answer === undefined) return new Response(null, { status: 204 });
    return Response.json(answer);
  });
  return sent;
};
