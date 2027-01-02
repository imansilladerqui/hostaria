import { said } from "./say";
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

const NDJSON = "application/x-ndjson";

const request = async (path: string, method: string, body?: unknown, accept?: string) => {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(accept ? { accept } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as {
      message?: string;
      code?: string;
    } | null;
    // Every screen shows what the server said, so it is translated here, once.
    const message = said(error?.message ?? "Something went wrong. Try again.");
    throw new ApiError(response.status, message, error?.code);
  }
  return response;
};

export const api = async <T>(path: string, method = "GET", body?: unknown): Promise<T> => {
  const response = await request(path, method, body);
  return (response.status === 204 ? undefined : await response.json()) as T;
};

type Event<T> =
  | { type: "text"; text: string }
  | { type: "reset" }
  | { type: "error"; message: string }
  | ({ type: "done" } & T);

/**
 * A POST whose answer is written while we watch: `heard` gets all the text so far each time there
 * is more. It resolves with the whole result, also if the server sends it in one piece.
 */
export const apiStream = async <T>(
  path: string,
  body: unknown,
  heard: (soFar: string) => void,
): Promise<T> => {
  const response = await request(path, "POST", body, NDJSON);
  const streamed = response.headers.get("content-type")?.startsWith(NDJSON);
  if (!streamed || !response.body) return (await response.json()) as T;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (pending + value).split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) {
      const event = JSON.parse(line) as Event<T>;
      if (event.type === "done") return event;
      if (event.type === "error") throw new ApiError(500, said(event.message));
      text = event.type === "reset" ? "" : text + event.text;
      heard(text);
    }
  }
  throw new ApiError(500, said("The answer was cut off. Try again."));
};

export type User = {
  id: string;
  email: string;
  name: string;
  isAdmin?: boolean;
  avatarUrl?: string;
  /** An administrator who has to add a passkey before anything else. */
  secondFactorMissing?: boolean;
};
