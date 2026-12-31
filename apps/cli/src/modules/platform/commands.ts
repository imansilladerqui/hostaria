import { api } from "../../kernel/api.js";
import { CliError, forget, login } from "../../kernel/auth.js";
import { clean, confirm } from "../../kernel/prompt.js";

export const PLATFORM_USAGE = `  login                      sign in from the browser
  logout                     revoke this terminal's access
  whoami                     who you are
  set-name "New Name"        change your name
  sessions                   connected access
  sessions revoke <id>       revoke an access`;

type Item = { id: string; createdAt: string; current: boolean; clientName?: string };
type Connections = { apps: Item[]; sessions: Item[] };

const connections = async (action?: string, id?: string) => {
  const { apps, sessions } = await api<Connections>("connections");
  if (action === "revoke") {
    const kind = apps.some((app) => app.id === id) ? "apps" : "sessions";
    if (!id || ![...apps, ...sessions].some((item) => item.id === id)) {
      throw new CliError("There is no access with that id");
    }
    if (!(await confirm("Revoke this access?"))) return console.log("Nothing was changed");
    await api(`connections/${kind}/${id}`, "DELETE");
    return console.log("Access revoked");
  }
  if (action) throw new CliError(PLATFORM_USAGE);
  const line = (item: Item, label: string) =>
    console.log(
      `  ${item.id}  ${clean(label)}${item.current ? " (current)" : ""}  ${new Date(item.createdAt).toLocaleString("en-GB")}`,
    );
  console.log("Applications:");
  for (const app of apps) line(app, app.clientName ?? "");
  console.log("Browsers:");
  for (const session of sessions) line(session, "Browser");
};

/** Returns false if the command is not one of this module's. */
export const platformCommand = async ([command, first, second]: string[]) => {
  switch (command) {
    case "login": {
      await login();
      const me = await api<{ name: string }>("me");
      console.log(`Signed in as ${me.name}`);
      return true;
    }
    case "logout": {
      const { apps } = await api<Connections>("connections");
      const current = apps.find((app) => app.current);
      if (current) await api(`connections/apps/${current.id}`, "DELETE");
      await forget();
      console.log("Signed out");
      return true;
    }
    case "whoami": {
      const me = await api<{ name: string; email: string }>("me");
      console.log(`${me.name} <${me.email}>`);
      return true;
    }
    case "set-name": {
      if (!first) throw new CliError(PLATFORM_USAGE);
      const me = await api<{ name: string }>("me");
      if (!(await confirm(`Change "${me.name}" to "${clean(first)}"?`))) {
        console.log("Nothing was changed");
        return true;
      }
      await api("me/name", "PATCH", { name: first });
      console.log("Name changed");
      return true;
    }
    case "sessions":
      await connections(first, second);
      return true;
    default:
      return false;
  }
};
