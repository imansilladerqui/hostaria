import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";

export const BASE_URL = new URL(process.env.HOSTARIA_URL ?? "http://hostaria.localhost:3100")
  .origin;
const CLIENT_ID = "hostaria-cli";
const DIRECTORY = join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "hostaria");
const FILE = join(DIRECTORY, "credentials.json");

type Credentials = { url: string; accessToken: string; refreshToken: string; expiresAt: number };

export class CliError extends Error {}

const save = async (tokens: {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}) => {
  const credentials: Credentials = {
    url: BASE_URL,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
  await mkdir(DIRECTORY, { recursive: true, mode: 0o700 });
  // Only your system user can read the tokens.
  await writeFile(FILE, JSON.stringify(credentials), { mode: 0o600 });
  return credentials;
};

export const forget = () => rm(FILE, { force: true });

const load = async () => {
  try {
    const credentials = JSON.parse(await readFile(FILE, "utf8")) as Credentials;
    // A token is never sent to an address other than the one that issued it.
    return credentials.url === BASE_URL ? credentials : undefined;
  } catch {
    return undefined;
  }
};

const tokenRequest = async (body: Record<string, string>) => {
  const response = await fetch(`${BASE_URL}/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({ client_id: CLIENT_ID, resource: `${BASE_URL}/api`, ...body }),
  });
  if (!response.ok) throw new CliError("Your access is no longer valid. Run: login");
  return save((await response.json()) as Parameters<typeof save>[0]);
};

export const accessToken = async () => {
  const credentials = await load();
  if (!credentials) throw new CliError("You are not signed in. Run: login");
  if (credentials.expiresAt > Date.now() + 30_000) return credentials.accessToken;
  const renewed = await tokenRequest({
    grant_type: "refresh_token",
    refresh_token: credentials.refreshToken,
  });
  return renewed.accessToken;
};

/** Opens the browser, waits for the callback on this machine and exchanges the code for tokens (PKCE). */
export const login = async () => {
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(16).toString("base64url");
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new CliError("Could not open a port");
  const redirectUri = `http://127.0.0.1:${address.port}/callback`;

  const url = new URL(`${BASE_URL}/oauth/auth`);
  url.search = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: "code",
    redirect_uri: redirectUri,
    scope: "hostaria",
    resource: `${BASE_URL}/api`,
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();

  const code = new Promise<string>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new CliError("Timed out")), 5 * 60_000);
    server.on("request", (request, response) => {
      const callback = new URL(request.url ?? "/", redirectUri);
      if (callback.pathname !== "/callback" || callback.searchParams.get("state") !== state) {
        response.writeHead(404).end();
        return;
      }
      clearTimeout(timeout);
      const value = callback.searchParams.get("code");
      response.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      response.end(value ? "Done. Go back to the terminal." : "Access was not granted.");
      if (value) resolve(value);
      else reject(new CliError("Access was not granted"));
    });
  });

  console.log(`Open this address to grant access:\n${url}`);
  if (!process.env.HOSTARIA_NO_BROWSER) {
    execFile(process.platform === "darwin" ? "open" : "xdg-open", [url.toString()], () => {});
  }
  try {
    await tokenRequest({
      grant_type: "authorization_code",
      code: await code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    });
  } finally {
    server.closeAllConnections();
    server.close();
  }
};
