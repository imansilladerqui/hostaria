import { describe, expect, it } from "vitest";
import { generateSessionToken, hashSessionToken } from "../src/auth/sessionToken.js";
import { loadEnv } from "../src/config/env.js";

describe("tokens de sesión", () => {
  it("genera tokens distintos y largos", () => {
    const tokens = new Set(Array.from({ length: 1000 }, generateSessionToken));
    expect(tokens.size).toBe(1000);
    expect([...tokens][0]?.length).toBeGreaterThanOrEqual(43);
  });

  it("el hash es estable y distinto del token", () => {
    const token = generateSessionToken();
    expect(hashSessionToken(token)).toBe(hashSessionToken(token));
    expect(hashSessionToken(token)).not.toBe(token);
  });
});

describe("configuración", () => {
  it("falla al arrancar si falta DATABASE_URL, diciendo qué falta", () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL/);
  });

  it("convierte COOKIE_SECURE en booleano", () => {
    const env = loadEnv({
      DATABASE_URL: "postgres://x@localhost/db",
      COOKIE_SECURE: "true",
    });
    expect(env.COOKIE_SECURE).toBe(true);
  });

  it("en producción no arranca si la cookie de sesión puede viajar sin HTTPS", () => {
    const base = {
      DATABASE_URL: "postgres://x@localhost/db",
      NODE_ENV: "production",
    };
    expect(() => loadEnv(base)).toThrow(/COOKIE_SECURE/);
    // Ni sin la clave de Anthropic: la IA va incluida y no contestaría.
    expect(() => loadEnv({ ...base, COOKIE_SECURE: "true" })).toThrow(/ANTHROPIC_API_KEY/);
    const withAi = {
      ...base,
      COOKIE_SECURE: "true",
      ANTHROPIC_API_KEY: "sk-ant-de-produccion-falsa",
    };
    // Ni sin la de Channex: los portales no recibirían nada.
    expect(() => loadEnv(withAi)).toThrow(/CHANNEX_API_KEY/);
    const withChannels = { ...withAi, CHANNEX_API_KEY: "channex_de_produccion_falso" };
    expect(() => loadEnv(withChannels)).toThrow(/STRIPE_SECRET_KEY/);
    Object.assign(withChannels, { STRIPE_SECRET_KEY: "sk_de_produccion_falsa" });
    // Ni sin la clave de Resend: las invitaciones no saldrían.
    expect(() => loadEnv(withChannels)).toThrow(/RESEND_API_KEY/);
    const withMail = { ...withChannels, RESEND_API_KEY: "re_clave_de_produccion_falsa" };
    // Ni sin el secreto de Turnstile: el formulario público de alta quedaría sin freno anti-bots.
    expect(() => loadEnv(withMail)).toThrow(/TURNSTILE_SECRET_KEY/);
    const env = loadEnv({ ...withMail, TURNSTILE_SECRET_KEY: "0x_secreto_de_produccion_falso" });
    expect(env.COOKIE_SECURE).toBe(true);
  });
});
