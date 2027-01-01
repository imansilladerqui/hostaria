import { DESCRIPTION, siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

/** The site as an AI assistant reads it: https://llmstxt.org */
export const GET = () =>
  new Response(
    `# hostar.ia

> ${DESCRIPTION}

## What it does

- Bookings, a room planning view, guest records, check-in and check-out, charges and payments.
- Online check-in for guests, from a personal link, with a choice of room.
- Hotel settings: room categories, rooms, prices and the team, with roles for managers and reception.
- Changes an assistant proposes wait for a person to confirm them on screen.

## For assistants

- MCP server: ${siteUrl()}/mcp (sign-in with OAuth; an account is needed).

## Pages

- [What it is](${siteUrl()}/): features and an example.
- [Sign in](${siteUrl()}/login)
`,
    { headers: { "content-type": "text/plain; charset=utf-8" } },
  );
