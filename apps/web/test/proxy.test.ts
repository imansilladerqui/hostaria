// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { config, proxy } from "../proxy";

const policy = () =>
  proxy(new NextRequest("http://x.test/login")).headers.get("content-security-policy") ?? "";

describe("security policy", () => {
  it("lets only this page's scripts run", () => {
    const [first, second] = [policy(), policy()];
    expect(first).toMatch(/script-src 'self' 'nonce-[\w+/=]+' 'strict-dynamic'/);
    expect(first).not.toBe(second);
    expect(first).toContain("'unsafe-eval'");
    vi.stubEnv("NODE_ENV", "production");
    expect(policy()).not.toContain("'unsafe-eval'");
    vi.unstubAllEnvs();
  });

  it("leaves what goes to the API alone", () => {
    const screens = new RegExp(`^${config.matcher[0]}$`);
    expect(screens.test("/login")).toBe(true);
    expect(screens.test("/api/me")).toBe(false);
  });
});
