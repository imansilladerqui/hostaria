export type User = { id: string; email: string; name: string };

/** Who is making the request and through which of the three doors. */
export type Actor = {
  user: User;
  channel: "ui" | "ai" | "cli";
  clientName?: string;
  sessionId?: string;
  grantId?: string;
};
