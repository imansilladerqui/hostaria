import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import * as account from "@/app/account/layout";
import * as activity from "@/app/activity/layout";
import * as admins from "@/app/admins/layout";
import * as connect from "@/app/connect/layout";
import * as forgot from "@/app/forgot/layout";
import * as hotels from "@/app/hotels/layout";
import * as invitation from "@/app/invitation/layout";
import RootLayout, { generateMetadata } from "@/app/layout";
import * as login from "@/app/login/layout";
import * as reset from "@/app/reset/layout";
import * as traces from "@/app/traces/layout";
import { browserName } from "@/modules/platform/browserName";
import { squarePhoto } from "@/modules/platform/squarePhoto";

vi.mock("next/font/google", () => ({
  Manrope: () => ({ variable: "body" }),
  Sora: () => ({ variable: "heading" }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers({ "accept-language": asked }),
}));
let asked = "";

describe("page frames", () => {
  it("gives each screen its own tab title", async () => {
    const pages = [
      account,
      activity,
      admins,
      connect,
      forgot,
      hotels,
      invitation,
      login,
      reset,
      traces,
    ];
    const titles = await Promise.all(
      pages.map(async (page) => (await page.generateMetadata()).title),
    );
    expect(new Set(titles).size).toBe(pages.length);
    for (const page of pages) {
      expect(renderToStaticMarkup(<page.default>inside</page.default>)).toBe("inside");
    }
    expect((await generateMetadata()).title).toMatchObject({ template: "Hostaria - %s" });
  });

  it("names the tabs in the reader's language", async () => {
    asked = "es-ES";
    expect((await login.generateMetadata()).title).toBe("Iniciar sesión");
    asked = "";
  });

  it("is in English", async () => {
    const html = renderToStaticMarkup(await RootLayout({ children: "inside" }));
    expect(html).toContain('lang="en"');
    expect(html).toContain('data-theme="light"');
  });
});

describe("naming a device", () => {
  it.each([
    ["Edg/1 Windows", "Edge (Windows)"],
    ["Firefox/1 Linux", "Firefox (Linux)"],
    ["Chrome/1 Android", "Chrome (Android)"],
    ["Safari/1 iPhone", "Safari (iOS)"],
    ["Safari/1 Macintosh", "Safari (Mac)"],
    ["curl/8", "Browser"],
  ])("%s", (agent, name) => {
    expect(browserName(agent)).toBe(name);
  });
});

describe("preparing a photo", () => {
  const file = new File(["x"], "me.png");

  it("refuses what it cannot use", async () => {
    const huge = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.png");
    await expect(squarePhoto(huge)).rejects.toThrow("larger than 2 MB");
    vi.stubGlobal("createImageBitmap", async () => Promise.reject(new Error("no")));
    await expect(squarePhoto(file)).rejects.toThrow("not a picture");
    vi.stubGlobal("createImageBitmap", async () => ({ width: 1, height: 1, close: () => {} }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    await expect(squarePhoto(file)).rejects.toThrow("cannot prepare");
    vi.restoreAllMocks();
  });
});
