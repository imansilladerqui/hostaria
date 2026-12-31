# hostaria

A free, AI-first hotel property management system (PMS). Everything can be done three ways: from a
screen, from an AI assistant and from the terminal, with the same user, permissions and activity log.

It is built as a **modular monolith**: one repository, one deploy, one database and one sign-in,
split into modules that could each leave on their own.

## Status

In development, not yet deployed. The first version of this repository is kept under the `v0` tag.

| Part                                                    | State   |
| ------------------------------------------------------- | ------- |
| Accounts, passkeys, administrators, activity log, email | Done    |
| Hotels and staff                                        | Done    |
| Rooms and default prices                                | Done    |
| Bookings                                                | Next    |
| Invoices and front-desk check-in                        | Pending |

**Design requirement:** most hotels will arrive by importing from their current PMS; typing things in
by hand will be the exception. Imported categories and rooms keep their own names and numbers, so new
data models must be able to take them as they are (and be matched again on a later import).

**Built with** TypeScript, NestJS, Next.js, React, Postgres, Drizzle, Tailwind and Docker. Needs
Node 24, pnpm and Docker.

## Run it

Needs Docker.

```bash
docker compose up --build -d
```

Create the first administrator (only works while there is none):

```bash
docker compose exec api node dist/modules/platform/createAdmin.js --email you@example.com --name "Your Name"
```

Then open <http://hostaria.localhost:3100>.

## Develop

```bash
pnpm dev
```

The database runs in Docker; the API and the web app run on your machine and reload on save. Stop
it with Ctrl-C. A new migration needs a restart. The design system is a packaged dependency, so its
changes arrive only after packing a new version.

## Accounts and administrators

- An administrator invites another from "Administrators", with a one-time link (24 hours) that can
  be copied or sent by email, and sent again while pending. They choose their own password.
- An administrator can remove another one, never themselves.
- Anyone can change their password in "My account", opened from your name at the foot of the menu (it signs out their other browsers) or ask for a
  link from the sign-in screen. Either way an email tells the owner that the password changed.
- "Activity log" shows an administrator what everyone did, and anyone else their own actions.

## Hotels and staff

A platform administrator creates each hotel in "Hotels" and invites its manager. Managers edit the
details and invite their team (_Manager_ or _Reception_). Each person sees only their own hotels.

A hotel has its own tabs: **Overview**, **Team**, **Rooms**, **Categories** and **Prices**.

Each hotel has its room **categories**, a default price per night for each, and its **rooms**. A new
category can create its rooms at once, numbered after the highest. A room
may have a price of its own, which replaces its category's. Managers and administrators change them;
reception only looks. A connected AI assistant can read them and propose a default price, which
changes only when you confirm it.
Only administrators are shown the invitation link; everyone else's goes by email alone.

In the terminal: `pnpm cli hotels`, `hotels team <id>` and `hotels invite`. An AI assistant can
list hotels and propose an invitation, which you confirm on **My account**.

The database keeps hotels apart too (Row Level Security): the module's queries run as the
`hostaria_hotels` role and say which hotel they are for, so one that forgets its filter returns
nothing of the others. A new hotel table needs its policy, and a test fails without it. The database
user that runs the migrations must be allowed to create roles.

## Second factor

Each user switches it on in "My account" and adds a passkey. After the password, signing in asks for
it. The passkey also signs in on its own, with no email or password. Once
there is a passkey, it also confirms important changes in place of the password. The terminal and AI assistants authorize in the browser, so they ask for it too; access granted
before it was on stays until revoked.

- Passkeys are tied to the address they were created on.
- Lost device (when developing): `pnpm --filter @hostaria/api reset-second-factor --email you@example.com` removes the
  passkeys and closes every session and app.

## Email

With no mail service, a message sent on your own machine becomes a file in `.mail/`: open it in the
browser to see it and follow its link. With Docker, copy them out first:
`docker compose cp api:/repo/.mail .`

To send for real, through [Resend](https://resend.com): copy `.env.example` to `.env`, set
`RESEND_API_KEY` and `MAIL_FROM` (a sender on a domain verified there) and restart.

Every kind of email has its own template in its module's `mails/` folder; they share the frame in
`kernel/mail/layout.ts`.

## Terminal

Needs Node 24+ and pnpm.

```bash
pnpm install && pnpm build
```

```bash
pnpm cli login
```

Also `logout`, `whoami`, `set-name "New Name"`, `sessions` and `sessions revoke <id>`.

## AI assistant (MCP)

The MCP server is at `http://hostaria.localhost:3100/mcp`. To add it to Claude Code:

```bash
claude mcp add --transport http hostaria http://hostaria.localhost:3100/mcp
```

Then run `/mcp` inside Claude Code and authorize it in the browser. Tools: `whoami` and
`change_name` (it only proposes; you confirm on **My account**).

claude.ai connectors cannot reach `localhost`.

## Code and tests

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test:coverage
```

Tests start a real Postgres in Docker. CI fails below 90 % of statements, functions and lines, or 85 % of
branches. On a pull request it also runs Lighthouse on the public screens (it only warns), suggests
automatic fixes and posts a quality report.

| Folder                          | What it holds                                                      |
| ------------------------------- | ------------------------------------------------------------------ |
| `apps/api/src/kernel`           | What every module relies on. Knows no module.                      |
| `apps/api/src/modules/activity` | AI proposals and the who-did-what log. Uses no module.             |
| `apps/api/src/modules/platform` | Users, sessions and the OAuth server. Uses `activity`.             |
| `apps/api/src/modules/hotels`   | Hotels and their teams. Uses `platform` and `activity`.            |
| `apps/web`                      | Screens; each module's pieces in `modules/`. The only public port. |
| `apps/cli`                      | Terminal tool; each module's commands in `modules/`.               |

## Module rules

`apps/api/test/boundaries.test.ts` enforces the first four.

1. A module is declared there with the modules it may use. No cycles.
2. Others import only its `index.ts`. No HTTP between modules.
3. It has its own Postgres schema and migrations. Nobody else reads or points at its tables.
4. Its screens only use the screens of modules it may use.
5. Its routes, MCP tools, commands and screens live with it.
6. When a module has to react to another without being known by it, the other announces and it
   registers, as `activity` does for confirmed proposals.

Turning modules on and off per hotel comes later.

## Conventions

Everything in the project is in English: code, comments, commands, routes, tool names, screen
text, errors and docs.

## Design system

Screens use `@hostaria/design-system`, a separate project. Until it is
published to a registry, its packed version lives in `vendor/`.

## Production

On a server whose domain points to it, with ports 80 and 443 open:

```bash
export POSTGRES_PASSWORD=... PUBLIC_URL=https://your.domain RESEND_API_KEY=... MAIL_FROM=...
docker compose -f compose.prod.yml up -d --build
docker compose -f compose.prod.yml exec api node dist/modules/platform/createAdmin.js \
  --email you@example.com --name "Your Name"
```

The database is dumped once a day and kept two weeks, in the `backups` volume. A copy on the same
server is not a backup: take them elsewhere, for example with
`docker compose -f compose.prod.yml cp backup:/backups ./backups`. To restore one (on a new server,
first create the role that dumps do not carry: `psql -c "create role hostaria_hotels nologin"`):

```bash
docker compose -f compose.prod.yml exec backup pg_restore --clean --if-exists -d hostaria /backups/FILE
```

Passkeys belong to the domain: changing it means adding them again.

## Before real use

- Make the second factor compulsory for administrators (today each user chooses it).
- Move the token signing key out of the database into a secrets manager.
- Copy the database backups off the server.
