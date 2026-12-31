export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const api = async <T>(path: string, method = "GET", body?: unknown): Promise<T> => {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new ApiError(response.status, error?.message ?? "Something went wrong. Try again.");
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
};

export type User = {
  id: string;
  email: string;
  name: string;
  isAdmin?: boolean;
  avatarUrl?: string;
};
