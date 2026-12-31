import { afterEach, describe, expect, it, vi } from "vitest";
import { ask, CliError, confirmTarget, databaseTarget, runCli } from "../src/kernel/config/cli.js";
import { loadEnv } from "../src/kernel/config/env.js";
import { WindowCounter } from "../src/kernel/windowCounter.js";
import { assertStrongPassword, parseAdmin } from "../src/modules/platform/firstAdmin.js";

const terminal = vi.hoisted(() => ({ answer: "" as string | null }));
vi.mock("node:readline", () => ({
  createInterface: ({ output }: { output: NodeJS.WritableStream }) => {
    let close = () => {};
    return {
      on: (_event: string, listener: () => void) => {
        close = listener;
      },
      close: () => close(),
      question: (prompt: string, reply: (answer: string) => void) => {
        output.write(prompt);
        queueMicrotask(() => {
          // Ctrl-C closes without an answer.
          if (terminal.answer === null) return close();
          output.write(terminal.answer);
          reply(terminal.answer);
        });
      },
    };
  },
}));

const LOCAL = "postgres://u:secret@localhost:5435/hostaria";
const inTerminal = (value: boolean) => {
  process.stdin.isTTY = value;
  process.stdout.isTTY = value;
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  process.exitCode = 0;
});

describe("which database a command writes to", () => {
  it("shows it without the password", () => {
    expect(databaseTarget(LOCAL)).toEqual({ local: true, label: "localhost:5435/hostaria" });
    expect(databaseTarget("postgres://u:p@db/hostaria").label).toBe("db:5432/hostaria");
    expect(databaseTarget("postgres://u:p@far.test/x?sslmode=require").local).toBe(false);
  });

  it("refuses unsafe connections", () => {
    expect(() => databaseTarget(`${LOCAL}?host=elsewhere`)).toThrow("does not accept");
    expect(() => databaseTarget("postgres://u:p@far.test/x")).toThrow("sslmode");
    expect(() => databaseTarget("postgres://u:p@far.test/x?sslmode=disable")).toThrow("sslmode");
  });

  it("has to be typed, in a real terminal", async () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.spyOn(console, "log").mockImplementation(() => {});
    inTerminal(false);
    await expect(confirmTarget(LOCAL)).rejects.toThrow("by hand");
    inTerminal(true);
    terminal.answer = " localhost:5435/hostaria ";
    await expect(confirmTarget(LOCAL)).resolves.toBeUndefined();
    terminal.answer = "no";
    await expect(confirmTarget(LOCAL)).rejects.toThrow("does not match");
    await expect(confirmTarget("postgres://u:p@far.test/x?sslmode=require")).rejects.toBeInstanceOf(
      CliError,
    );
    expect(write).toHaveBeenCalled();
  });

  it("does not echo a hidden answer, and can be cancelled", async () => {
    const written: string[] = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
    terminal.answer = "very-secret";
    await expect(ask("Password: ", { hidden: true })).resolves.toBe("very-secret");
    expect(written.join("")).not.toContain("very-secret");
    terminal.answer = null;
    await expect(ask("Name: ")).rejects.toThrow("Cancelled");
  });

  it("prints only the code of an unexpected error", async () => {
    const printed: string[] = [];
    vi.spyOn(console, "error").mockImplementation((line) => void printed.push(line));
    for (const error of [
      new CliError("Safe to show"),
      Object.assign(new Error("secret"), { code: "42P01" }),
      Object.assign(new Error("secret"), { cause: { code: "ECONNREFUSED" } }),
      new Error("secret"),
    ]) {
      await runCli(async () => {
        throw error;
      });
    }
    expect(process.exitCode).toBe(1);
    expect(printed).toEqual([
      "Safe to show",
      "The command failed (code 42P01)",
      "The command failed (code ECONNREFUSED)",
      "The command failed (code unknown)",
    ]);
  });
});

describe("the first administrator", () => {
  it("needs a real email and name", () => {
    expect(() => parseAdmin({ email: "no", name: "Jane" })).toThrow("email");
    expect(() => parseAdmin({ email: "jane@example.com", name: "J" })).toThrow("name");
  });

  it("needs a password that is hard to guess", () => {
    const check = (password: string) => () => assertStrongPassword(password, "jane@example.com");
    expect(check("short")).toThrow("characters");
    expect(check("x".repeat(2000))).toThrow("characters");
    expect(check("aaaaaaaaaaaaaaaa")).toThrow("predictable");
    expect(check("my-hostar-password-1")).toThrow("predictable");
    expect(check("jane-likes-green-rivers")).toThrow("predictable");
    expect(check("purple-otter-lamp-violin-42")).not.toThrow();
  });
});

describe("settings", () => {
  it("names what is missing, never the value", () => {
    vi.stubEnv("DATABASE_URL", "not-a-url-secret");
    vi.stubEnv("PUBLIC_URL", "http://x.test");
    expect(loadEnv).toThrow(/DATABASE_URL$/);
  });

  it("sweeps expired counts once there are many", () => {
    let now = 0;
    const counter = new WindowCounter(10, () => now);
    for (let i = 0; i < 10_000; i++) counter.increment(`key-${i}`);
    expect(counter.remainingMs("key-1")).toBe(10);
    now = 20;
    counter.increment("fresh");
    expect(counter.size).toBe(1);
    expect(counter.remainingMs("key-1")).toBe(0);
    counter.reset("fresh");
    expect(counter.count("fresh")).toBe(0);
  });
});
