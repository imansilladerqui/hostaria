# hostaria

A free, AI-first hotel property management system (PMS). Everything can be done three ways: from a
screen, from an AI assistant and from the terminal, with the same user, permissions and activity log.

It is built as a **modular monolith**: one repository, one deploy, one database and one sign-in,
split into modules that could each leave on their own.

Press ⌘K (Ctrl+K) on any screen to jump to another screen or to a guest.

Managers can bring rooms, guests and bookings from a CSV file (Hotel → Import): the AI suggests
what each column is from the headers alone, a person checks what would be added, and every import
is kept on record. The files are emptied after three years, as the guest registry is.

## Status

In development, not yet deployed. The first version of this repository is kept under the `v0` tag.

| Part                                                    | State   |
| ------------------------------------------------------- | ------- |
| Accounts, passkeys, administrators, activity log, email | Done    |
| Hotels and staff                                        | Done    |
| Rooms and default prices                                | Done    |
| Bookings                                                | Done    |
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
it with Ctrl-C. A new migration needs a restart. Changes to the design system are
rebuilt and reload like the rest.

## Accounts and administrators

- An administrator invites another from "Administrators", with a one-time link (24 hours) that can
  be copied or sent by email, and sent again while pending. They choose their own password.
- An administrator can remove another one, never themselves.
- Anyone can change their password in "My account", opened from your name at the foot of the menu (it signs out their other browsers) or ask for a
  link from the sign-in screen. Either way an email tells the owner that the password changed.
- "Activity" shows an administrator what everyone did, and anyone else their own actions.

## Hotels and staff

A platform administrator creates each hotel in "Hotels" and invites its manager. Managers edit the
details and invite their team (_Manager_ or _Reception_). Each person sees only their own hotels.

A hotel has its own tabs: **Overview**, **Bookings**, **Guests**, **Team**, **Rooms**, **Categories**
and **Prices**.

**Bookings** put a guest in a room from check-in to check-out, at a price per night agreed then. The
database refuses two stays in one room on the same night. A cancelled booking frees the room and
stays on record. Everyone at the hotel works with guests and bookings.
The price starts as the room's own or its category's. By hand, a check-in cannot be before today at
the hotel; imported bookings keep their dates.
A booking made by hand emails the guest a confirmation, if there is an email; imports send nothing.

The daily work, **Planning**, **Bookings** and **Guests**, is in the main menu and uses the whole
screen; a hotel under **Hotels** holds its settings: details, team, rooms, categories and prices.

**Home** sums up the day: for a hotel's team, who arrives, who leaves and the free rooms; for an
administrator, the money collected and the new guests and bookings day by day, the platform's totals
and every hotel.

**Planning** shows a hotel as a building: two weeks of occupancy, every room by floor on the day
picked, and from a room, book it, check in, open the account or move the stay to another free room.

At the desk, **check-in** completes the guest's details (all of them are required) and starts the
stay. Each booking has an **account**: its nights, extra charges and the payments received. Payments
are only recorded: nothing is charged to anyone, and a card payment needs the terminal's ticket number. From check-in on, the booking can no longer be edited, but it can be cancelled at any time before
check-out, and a guest leaving early ends the stay today. Both free the room; money paid over is
recorded as a refund. **Check-out** needs the account settled, and closes it.

An assistant can add categories, rooms, guests and bookings together with `add_records`, the way
another system's files have them: records name each other, what exists is skipped, and nothing is
written until you confirm it.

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

| Folder                           | What it holds                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------- |
| `apps/api/src/kernel`            | What every module relies on. Knows no module.                                           |
| `apps/api/src/modules/activity`  | AI proposals and the who-did-what log. Uses no module.                                  |
| `apps/api/src/modules/platform`  | Users, sessions and the OAuth server. Uses `activity`.                                  |
| `apps/api/src/modules/hotels`    | Hotels and their teams. Uses `platform` and `activity`.                                 |
| `apps/api/src/modules/checkin`   | Online check-in. Uses `hotels` and `activity`.                                          |
| `apps/api/src/modules/assistant` | The chat with the assistant. Uses `hotels`, and other modules only through their tools. |
| `apps/api/src/modules/imports`   | Bringing data in from files, and the record of each. Uses `hotels`.                     |
| `apps/web`                       | Screens; each module's pieces in `modules/`. The only public port.                      |
| `apps/cli`                       | Terminal tool; each module's commands in `modules/`.                                    |

## Assistant evals

`pnpm --filter @hostaria/api eval` puts the assistant's cases (`apps/api/evals/cases.ts`) to the
real model, on a throwaway database with made-up guests. **Every run costs money**, so no test or CI
job starts it. It needs Docker and `ANTHROPIC_API_KEY` (read from `.env`), and writes what was
answered, what failed and the tokens used to `apps/api/evals/results/`.

- `EVAL_RUNS=3` repeats each case: a model does not answer the same twice.
- `EVAL_DRY=1` calls no model, to check the runner itself.
- A failure seen in real use becomes a new case.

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

Screens use `@hostaria/design-system`, in `packages/design-system`: tokens, brand and React
components. Its showcase runs with `pnpm storybook`.

## Languages

English and Spanish. Each person chooses in My account, and the choice follows their account; before
that, the browser's language decides. Texts are keys with both languages in a JSON per domain:
`apps/web/locales/`, `packages/design-system/src/locales/` and, for mail, a JSON beside each
template in `apps/api`. A guest has no account: mail is in Spanish if their country speaks it, or,
with no country, if the hotel is in Spain.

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

## Two-step verification

Compulsory for administrators, enforced on the server: until they add a passkey, the screens, the
terminal and AI assistants open nothing else, and afterwards they cannot turn it off. Everyone else
chooses. Someone who loses every device gets back with the terminal's reset, then adds a new one.

## Guest data

Once a day the server forgets what the law no longer asks to keep, counted from the end of a
guest's latest booking (or from the day they were added, if they never had one):

| After   | What happens                                           | Why                                            |
| ------- | ------------------------------------------------------ | ---------------------------------------------- |
| 3 years | Email, phone, country and identity document are erased | Traveller registry, RD 933/2021                |
| 6 years | The name becomes "Removed guest"                       | Accounting records, Código de Comercio art. 30 |

Bookings and payments stay. The activity log and the backups are not rewritten.

## Email limits

Each address gets at most this many messages an hour, each kind counted apart:

| Kind                                      | Per hour |
| ----------------------------------------- | -------- |
| Password reset                            | 3        |
| Invitations                               | 10       |
| Password changed                          | 10       |
| Booking confirmations and online check-in | 50       |

## Online check-in

Off until a manager turns it on, in "Online check-in". Guests then get a personal link with their
booking confirmation, or two days before arriving, and a reminder that day if they have not used
it. Whoever booked fills in everyone in the room with what RD 933/2021 asks, and may choose among
the free rooms of their category and price if the hotel allows it. At the desk, documents are
checked against what was typed and each traveller over 14 signs the printed page. No photo or copy
of a document is asked for or kept. Travellers are erased three years after the stay.

A manager can also set the logo and one of seven colours for the guests' pages, and put check-in on
the hotel's website:

- **A button, no developer:** link to `/checkin/find?hotel=<id>` (shown in "Online check-in"). The
  guest types the booking code from their confirmation and their email, and the link is emailed.
- **The API, with a key:** up to five per hotel, shown once, only their hash stored. From the
  hotel's server, never from the page:

| Call                        | With                             | Does                                                   |
| --------------------------- | -------------------------------- | ------------------------------------------------------ |
| `POST /api/checkin/session` | `Authorization: Hotel <key>`     | `{code, email}` → `{token, url}` of that booking       |
| `GET /api/checkin/stay`     | `Authorization: Checkin <token>` | The stay and what was filled in                        |
| `PUT /api/checkin/stay`     | `Authorization: Checkin <token>` | `{travellers, arrivalTime}`                            |
| `GET /api/checkin/rooms`    | `Authorization: Checkin <token>` | The rooms the guest may choose, if the hotel lets them |
| `PUT /api/checkin/room`     | `Authorization: Checkin <token>` | `{roomId}`                                             |

With `ANTHROPIC_API_KEY` set, the guest can also do it by chatting: hostar.ia asks for what is
missing, in their language, and shows the details for the guest to confirm. The model saves nothing,
and the conversation is not kept. Documents, phones and emails are hidden from the model when
recognised; names, birth dates and addresses do reach it. Limits: 40 messages an hour per booking
and 300 per hotel; tokens are logged, not stored. The form is always there.

Once done, the guest sees a QR code, and gets it by email the first time, that opens their check-in
on the hotel's screen, for whoever is signed in there. Wrong links, keys and codes are limited per address, and the link of one booking
is emailed on request at most three times an hour.

The link's token travels after `#`, and the guest's API takes it in the `Authorization` header
(`Checkin <token>`), so it is in no server log. Only its hash is stored. Sending the data to
SES.Hospedajes is not built.

## hostar.ia

"hostar.ia" in the menu is a chat about one hotel: arrivals, free rooms, prices for managers and how
far each online check-in got, and what the hotel wrote down. It runs on Claude Haiku 5.5. To turn it on, put a key from
console.anthropic.com in `.env` as `ANTHROPIC_API_KEY` and restart. **Every question costs money**, with a
monthly cap per hotel (below). Without a key the screen says it is not connected.

- It uses the same tools as an external assistant, with the person's own permissions. The hotel
  comes from the address, never from the model.
- It changes nothing by itself: a change is proposed under the chat and a person confirms it. It can
  propose prices, invitations, records and sending the online check-in link.
- Booking and checking a guest in open their form under the chat, filled with what was said. The
  person completes it and sends it, with the same call and permissions as from their screens. An
  outside assistant proposes the check-in instead.
- Guests' full names, emails, phones, identity documents, bank accounts and cards are swapped for
  labels before anything reaches the model, and swapped back in the answer. A first name on its own
  is not recognised.
- Conversations are private to each person, kept by the database too, and deleted after 90 days.
- Every call to the model from the staff chat records its tokens in `assistant.usage`.
- Every answer, staff or guest, leaves a trace: each model call and tool, how long it took, its
  tokens and how it ended. Never what was said or looked up. Platform administrators read the latest
  200 in "AI usage"; they are deleted after 90 days.
- The hotel's rules, schedules and services are written by its managers in Settings, "Documents"
  (up to 50). The AI, and outside assistants, search them with `search_documents` and answer from the
  pieces found. The search is Postgres full text, in Spanish and English: no other service, no cost.
  Guests' data does not belong there. The guest check-in chat reads only those a manager marks
  "Guests can read it", off by default. So a guest with a check-in link may learn about those, and nothing else.
- Each person has their own memory, per hotel: up to 20 short preferences sent with their
  questions. The AI only shows what it would keep, the person confirms it, and they remove it under
  "Memory". Notes with a guest's full name, email, phone or document are refused. They go when the
  account does.
- Each hotel has a monthly spending limit on the AI, $1 unless a platform administrator sets
  another in "AI usage", where each hotel also has a switch that turns its AI off (staff and guest
  chats; outside assistants, which you do not pay for, keep their tools). The cost of staff and guest chats is estimated from their
  traces with Haiku 5.5's prices (`apps/api/src/kernel/ai/price.ts`), by UTC month. At the limit the
  chats stop before calling the model; forms and screens keep working. Answers already under way
  finish, so a little may go over. The account's own limit in console.anthropic.com is the backstop.
- A provider is one class: `ModelClient`, in `apps/api/src/kernel/ai/model.ts`.
- 60 questions an hour per person.

## Assistant benchmark

`pnpm --filter @hostaria/api benchmark` asks the same eight questions, three times each, through a
direct API call and through our harness, with a small hotel (2 rooms, 2 bookings) and a busy one
(30 rooms, 152 bookings). It costs money (a few cents). Same model and effort. Run of 2027-01-02:

| Hotel | Way                            | Correct | Median time | Input tokens | USD per 1,000 | Calls with guests' data |
| ----- | ------------------------------ | ------- | ----------- | ------------ | ------------- | ----------------------- |
| small | Direct, no data                | 5/24    | 1.8 s       | 69           | 0.15          | 0/24                    |
| small | Direct, all data in the prompt | 24/24   | 1.4 s       | 786          | 0.16          | 24/24                   |
| small | Harness                        | 24/24*  | 2.2 s       | 16,228       | 0.31          | 0/24                    |
| busy  | Direct, no data                | 5/24    | 1.8 s       | 69           | 0.14          | 0/24                    |
| busy  | Direct, all data in the prompt | 24/24   | 1.2 s       | 32,871       | 3.38          | 24/24                   |
| busy  | Harness                        | 24/24   | 2.2 s       | 16,317       | 0.28          | 0/24                    |

\* The grader counted 23: one correct French answer was not recognised as French.

Input tokens include those read from the cache, which cost a tenth: most of the harness's are its
instructions and tools. Only questions are measured: a direct call cannot open forms or propose
changes (the evals cover those). "Guests' data" means their names or emails left for the model.

## Before real use

- Move the token signing key out of the database into a secrets manager.
- Copy the database backups off the server.

## Roles

Enforced on the server; the menu only follows. Administrators see the hotel's screens once inside a
hotel, as support.

| What                                                                               | Administrator | Manager | Reception |
| ---------------------------------------------------------------------------------- | ------------- | ------- | --------- |
| Home                                                                               | Platform      | Hotel   | Hotel     |
| Planning, bookings, guests, check-in and out, charges                              | Support       | Yes     | Yes       |
| Cancel before check-in, no-show, extend, change room                               | Support       | Yes     | Yes       |
| Take back a check-in, check-out, cancellation or no-show                           | Yes           | Yes     | No        |
| Money given back, lines taken off an account                                       | Support       | Yes     | No        |
| Hotel settings: details, rooms, prices, team, documents                            | Yes           | Yes     | No        |
| Online check-in: arrivals, travellers, sending links                               | Support       | Yes     | Yes       |
| Online check-in: settings, logo, colour and API keys                               | Yes           | Yes     | No        |
| hostar.ia: asking about the hotel,  within what one may see                        | Support       | Yes     | Yes       |
| hostar.ia: one's own memory notes                                                  | Own           | Own     | Own       |
| Activity                                                                           | Everything    | Hotel   | Own       |
| Add hotels and administrators                                                      | Yes           | No      | No        |
| AI usage: traces, costs and hotel limits: what the AI did to answer, across hotels | Yes           | No      | No        |

A booking goes from confirmed to checked in and checked out. Before check-in it can instead be
cancelled, or marked as a no-show from its arrival day; neither owes nights, only what is charged.
With the guest in the house it can be extended or ended early, not cancelled.
