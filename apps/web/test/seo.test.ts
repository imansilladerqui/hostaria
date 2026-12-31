import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/llms.txt/route";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("what search engines and assistants see", () => {
  it("names the public address, and keeps the private screens out", async () => {
    vi.stubEnv("PUBLIC_URL", "https://hotel.example");
    const rules = robots();
    expect(rules.sitemap).toBe("https://hotel.example/sitemap.xml");
    expect(JSON.stringify(rules.rules)).toContain("/guests");
    expect(sitemap()).toEqual([
      { url: "https://hotel.example/" },
      { url: "https://hotel.example/login" },
    ]);
    const text = await GET().text();
    expect(text).toContain("# hostar.ia");
    expect(text).toContain("https://hotel.example/mcp");
  });
});
