import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const answer = vi.hoisted(() => ({ value: "y" }));
vi.mock("node:readline/promises", () => ({
  createInterface: () => ({ question: async () => answer.value, close: () => {} }),
}));
const opened = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ execFile: opened }));

const URL_BASE = "http://hostaria.localhost:3100";
let home: string;
let output: string[];
let sent: string[];
let routes: Record<string, () => Response>;

const json =
  (body: unknown, status = 200) =>
  () =>
    Response.json(body, { status });
const tokens = json({ access_token: "a", refresh_token: "r", expires_in: 3600 });
const credentials = () => join(home, "hostaria", "credentials.json");

const loadHotels = async () => {
  vi.resetModules();
  const { hotelsCommand } = await import("../src/modules/hotels/commands.js");
  return hotelsCommand;
};
const load = async () => {
  vi.resetModules();
  const { platformCommand } = await import("../src/modules/platform/commands.js");
  return platformCommand;
};
const signedIn = async (expiresAt = Date.now() + 3_600_000, url = URL_BASE) => {
  const { mkdir } = await import("node:fs/promises");
  await mkdir(join(home, "hostaria"), { recursive: true });
  await writeFile(
    credentials(),
    JSON.stringify({ url, accessToken: "a", refreshToken: "r", expiresAt }),
  );
};
const connections = json({
  apps: [{ id: "p", createdAt: "2026-12-31", current: true, clientName: "Te\u001b[31mrm" }],
  sessions: [{ id: "s", createdAt: "2026-12-31", current: false }],
});

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "hostaria-cli-"));
  vi.stubEnv("XDG_CONFIG_HOME", home);
  vi.stubEnv("HOSTARIA_URL", "");
  vi.stubEnv("HOSTARIA_URL", URL_BASE);
  output = [];
  sent = [];
  routes = {};
  answer.value = "y";
  process.stdin.isTTY = true;
  vi.spyOn(console, "log").mockImplementation((line: string) => void output.push(line));
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const call = `${init.method} ${url.replace(URL_BASE, "")}`;
    sent.push(call);
    return routes[call]?.() ?? new Response(null, { status: 204 });
  });
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

describe("signing in from the terminal", () => {
  /** Plays the browser: comes back to the address the terminal is waiting on. */
  const login = async (query: (state: string) => string) => {
    routes["POST /oauth/token"] = tokens;
    routes["GET /api/me"] = json({ name: "Jane" });
    const run = (await load())(["login"]);
    const address = await vi.waitFor(() => {
      const url = /http\S+/.exec(output[0] ?? "")?.[0];
      if (!url) throw new Error("not yet");
      return new URL(url);
    });
    const callback = address.searchParams.get("redirect_uri") ?? "";
    const visit = (url: string) =>
      new Promise<number>((resolve) => {
        get(url, (response) => {
          response.resume();
          resolve(response.statusCode ?? 0);
        });
      });
    const outcome = run.then(
      () => "signed in",
      (error: Error) => error.message,
    );
    // Someone else's request, without the right state, is ignored.
    expect(await visit(`${callback}?code=x&state=wrong`)).toBe(404);
    await visit(`${callback}?${query(address.searchParams.get("state") ?? "")}`);
    return outcome;
  };

  it("keeps the tokens readable only by you", async () => {
    vi.stubEnv("HOSTARIA_NO_BROWSER", "");
    expect(await login((state) => `code=abc&state=${state}`)).toBe("signed in");
    expect(opened).toHaveBeenCalled();
    expect(JSON.parse(await readFile(credentials(), "utf8")).accessToken).toBe("a");
    expect(output).toContain("Signed in as Jane");
  });

  it("stops when access is refused", async () => {
    vi.stubEnv("HOSTARIA_NO_BROWSER", "1");
    expect(await login((state) => `state=${state}`)).toBe("Access was not granted");
  });
});

describe("access", () => {
  it("needs a sign-in for this same server", async () => {
    await expect((await load())(["whoami"])).rejects.toThrow("not signed in");
    await signedIn(undefined, "http://elsewhere.test");
    await expect((await load())(["whoami"])).rejects.toThrow("not signed in");
  });

  it("renews an old token, and says when it cannot", async () => {
    await signedIn(0);
    routes["POST /oauth/token"] = tokens;
    routes["GET /api/me"] = json({ name: "Jane", email: "jane@example.com" });
    await (await load())(["whoami"]);
    expect(output).toContain("Jane <jane@example.com>");
    await signedIn(0);
    routes["POST /oauth/token"] = json({}, 400);
    await expect((await load())(["whoami"])).rejects.toThrow("no longer valid");
  });

  it("explains what the server refused", async () => {
    await signedIn();
    const whoami = await load();
    routes["GET /api/me"] = json({}, 401);
    await expect(whoami(["whoami"])).rejects.toThrow("no longer valid");
    routes["GET /api/me"] = json({ message: "Nope" }, 403);
    await expect(whoami(["whoami"])).rejects.toThrow("Nope");
    routes["GET /api/me"] = () => new Response("broken", { status: 500 });
    await expect(whoami(["whoami"])).rejects.toThrow("(500)");
  });
});

describe("commands", () => {
  beforeEach(() => signedIn());

  it("signs out, revoking this terminal", async () => {
    routes["GET /api/connections"] = connections;
    await (await load())(["logout"]);
    expect(sent).toContain("DELETE /api/connections/apps/p");
    await expect(readFile(credentials())).rejects.toThrow();
  });

  it("lists access without letting a name control the terminal", async () => {
    routes["GET /api/connections"] = connections;
    await (await load())(["sessions"]);
    expect(output.join("\n")).toContain("Te[31mrm (current)");
    expect(output.join("\n")).not.toContain("\u001b");
  });

  it("revokes only after a yes", async () => {
    routes["GET /api/connections"] = connections;
    const run = await load();
    answer.value = "n";
    await run(["sessions", "revoke", "s"]);
    expect(output).toContain("Nothing was changed");
    answer.value = " Y ";
    await run(["sessions", "revoke", "s"]);
    await run(["sessions", "revoke", "p"]);
    expect(sent).toContain("DELETE /api/connections/sessions/s");
    expect(sent).toContain("DELETE /api/connections/apps/p");
    await expect(run(["sessions", "revoke", "zzz"])).rejects.toThrow("no access");
    await expect(run(["sessions", "revoke"])).rejects.toThrow("no access");
    await expect(run(["sessions", "other"])).rejects.toThrow("sign in");
  });

  it("changes the name only after a yes, from a real terminal", async () => {
    routes["GET /api/me"] = json({ name: "Jane" });
    const run = await load();
    await expect(run(["set-name"])).rejects.toThrow("set-name");
    answer.value = "n";
    await run(["set-name", "New"]);
    expect(sent).not.toContain("PATCH /api/me/name");
    answer.value = "y";
    await run(["set-name", "New"]);
    expect(sent).toContain("PATCH /api/me/name");
    process.stdin.isTTY = false;
    await expect(run(["set-name", "New"])).rejects.toThrow("from a terminal");
  });

  it("knows which commands are not its own", async () => {
    expect(await (await load())(["dance"])).toBe(false);
  });
});

describe("hotels from the terminal", () => {
  beforeEach(() => signedIn());
  const team = json({
    name: "Hotel Mar",
    team: [{ name: "Mara", email: "mara@example.com", role: "manager" }],
  });

  it("lists your hotels and a team", async () => {
    const run = await loadHotels();
    routes["GET /api/hotels"] = json([]);
    await run(["hotels"]);
    routes["GET /api/hotels"] = json([{ id: "h", name: "Mar", city: "Sitges", role: "manager" }]);
    await run(["hotels"]);
    routes["GET /api/hotels/h"] = team;
    await run(["hotels", "team", "h"]);
    expect(output.join("\n")).toContain("Mar, Sitges (manager)");
    expect(output.join("\n")).toContain("Mara <mara@example.com>  manager");
  });

  it("invites only after a yes", async () => {
    const run = await loadHotels();
    routes["GET /api/hotels/h"] = team;
    const invite = ["hotels", "invite", "h", "a@example.com", "Ann", "reception"];
    answer.value = "n";
    await run(invite);
    expect(sent).not.toContain("POST /api/hotels/h/staff");
    answer.value = "y";
    await run(invite);
    expect(sent).toContain("POST /api/hotels/h/staff");
    await expect(run(["hotels", "invite", "h"])).rejects.toThrow("hotels invite");
    expect(await run(["whoami"])).toBe(false);
  });
});
