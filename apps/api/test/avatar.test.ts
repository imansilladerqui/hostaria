import type { INestApplication } from "@nestjs/common";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Browser, resetData, startApp } from "./harness.js";

let app: INestApplication;

beforeAll(async () => {
  app = await startApp();
});
beforeEach(() => resetData(app));
afterAll(() => app.close());

const JPEG = (
  await sharp({ create: { width: 32, height: 32, channels: 3, background: "blue" } })
    .jpeg()
    .toBuffer()
).toString("base64");

const signedIn = async () => {
  const browser = new Browser();
  expect((await browser.login()).status).toBe(200);
  return browser;
};
const upload = (browser: Browser, image: string) =>
  browser.request("/api/me/avatar", { method: "PUT", body: { image } });
const avatarUrl = async (browser: Browser) =>
  ((await (await browser.request("/api/me")).json()) as { avatarUrl?: string }).avatarUrl;

describe("profile photo", () => {
  it("is saved, served back and removed", async () => {
    const browser = await signedIn();
    expect(await avatarUrl(browser)).toBeUndefined();
    expect((await upload(browser, JPEG)).status).toBe(204);
    const image = await browser.request((await avatarUrl(browser)) ?? "");
    expect(image.headers.get("content-type")).toBe("image/jpeg");
    const stored = Buffer.from(await image.arrayBuffer());
    expect(await sharp(stored).metadata()).toMatchObject({ format: "jpeg", width: 128 });
    await browser.request("/api/me/avatar", { method: "DELETE" });
    expect(await avatarUrl(browser)).toBeUndefined();
  });

  it("refuses anything that is not a small JPEG", async () => {
    const browser = await signedIn();
    const script = Buffer.from("<svg onload=alert(1)>").toString("base64");
    expect((await upload(browser, script)).status).toBe(422);
    const huge = Buffer.concat([Buffer.from(JPEG, "base64"), Buffer.alloc(20_000)]);
    expect((await upload(browser, huge.toString("base64"))).status).toBe(422);
    expect(await avatarUrl(browser)).toBeUndefined();
  });

  it("is private to a signed-in person", async () => {
    expect((await new Browser().request("/api/me/avatar")).status).toBe(401);
  });
});
