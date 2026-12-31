import { accessToken, BASE_URL, CliError } from "./auth.js";

export const api = async <T>(path: string, method = "GET", body?: unknown): Promise<T> => {
  const response = await fetch(`${BASE_URL}/api/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${await accessToken()}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 401) throw new CliError("Your access is no longer valid. Run: login");
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new CliError(error?.message ?? `The request failed (${response.status})`);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
};
