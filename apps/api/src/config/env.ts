import { z } from "zod";

/**
 * Las variables de entorno se validan al arrancar. Si falta algo, la API no arranca
 * y el error dice qué falta: mejor fallar al principio que a mitad de una reserva.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.url(),
  PORT: z.coerce.number().int().positive().default(4001),
  COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /** La cola de partes (BullMQ) vive en Redis. En local, el Redis del docker-compose. */
  REDIS_URL: z.url().default("redis://localhost:6380"),
  /** Dónde vive el panel: a esa dirección llevan los enlaces de los correos. */
  WEB_ORIGIN: z.url().default("http://localhost:4000"),
  /**
   * La dirección desde la que salen los correos (altas e invitaciones). El NOMBRE que se ve
   * se cambia en los ajustes de la plataforma; la dirección no, porque el dominio tiene que
   * estar verificado en el proveedor de correo (SPF y DKIM) o el correo acaba en spam.
   */
  MAIL_FROM: z.email().default("altas@hostaria.local"),
  /**
   * La clave de la API de Resend (resend.com → API Keys, con permiso de envío). Sin ella, enviar
   * un correo falla con un aviso claro. MAIL_FROM tiene que ser de un dominio verificado en Resend.
   */
  RESEND_API_KEY: z.preprocess(
    // Vacía (como la deja `vercel env pull` con una variable sensible) es «sin clave».
    (value) => (value === "" ? undefined : value),
    z.string().min(20).optional(),
  ),
  /**
   * El secreto de Cloudflare Turnstile (dash.cloudflare.com → Turnstile), la prueba anti-bots
   * del formulario público de alta. Sin él no se pide la prueba. En local sirven las claves de
   * prueba de Cloudflare; en producción, la del widget del dominio.
   */
  TURNSTILE_SECRET_KEY: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(20).optional(),
  ),
  /**
   * La clave de hostar.ia en Anthropic: la IA va incluida, así que es una para todos los hoteles.
   * Sin ella, la IA contesta que no está disponible.
   */
  ANTHROPIC_API_KEY: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(20).optional(),
  ),
  /** La clave de hostar.ia en Channex: una para todos los hoteles. */
  CHANNEX_API_KEY: z.string().min(1).optional(),
  /** La de pruebas por defecto; en producción, https://app.channex.io/api/v1. */
  CHANNEX_API_URL: z.url().default("https://staging.channex.io/api/v1"),
  /** La clave secreta de Stripe (cobros online). Sin ella no se puede reservar online. */
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Lo que en producción no puede quedar al valor de desarrollo. Olvidar COOKIE_SECURE dejaría
 * viajar la cookie de sesión sin HTTPS: mejor que la API no arranque.
 */
const productionProblems = (env: Env) => {
  if (env.NODE_ENV !== "production") return [];
  return [
    !env.COOKIE_SECURE &&
      "COOKIE_SECURE: en producción debe ser true (la cookie de sesión solo por HTTPS)",
    !env.ANTHROPIC_API_KEY &&
      "ANTHROPIC_API_KEY: en producción, la clave de hostar.ia para la IA incluida",
    !env.CHANNEX_API_KEY &&
      "CHANNEX_API_KEY: en producción, la clave de hostar.ia para los portales",
    !env.STRIPE_SECRET_KEY && "STRIPE_SECRET_KEY: en producción, la clave de Stripe para cobrar",
    !env.RESEND_API_KEY && "RESEND_API_KEY: en producción, la clave de Resend para enviar correos",
    !env.TURNSTILE_SECRET_KEY &&
      "TURNSTILE_SECRET_KEY: en producción, el secreto de Turnstile del formulario de alta",
  ].filter((problem) => typeof problem === "string");
};

export const loadEnv = (source: NodeJS.ProcessEnv = process.env): Env => {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`Configuración inválida:\n${problems.join("\n")}`);
  }
  const problems = productionProblems(parsed.data);
  if (problems.length) throw new Error(`Configuración inválida:\n${problems.join("\n")}`);
  return parsed.data;
};
