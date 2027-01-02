import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.url(),
  PUBLIC_URL: z.url().transform((value) => new URL(value).origin),
  API_PORT: z.coerce.number().int().positive().default(4100),
  /** From resend.com. Mail really leaves only with this and `MAIL_FROM`. */
  RESEND_API_KEY: z.preprocess((value) => value || undefined, z.string().optional()),
  /** A sender on a domain verified in Resend. `onboarding@resend.dev` only reaches your own. */
  MAIL_FROM: z.preprocess((value) => value || undefined, z.email().optional()),
  /** From console.anthropic.com. Without it the assistant says it is not connected. */
  ANTHROPIC_API_KEY: z.preprocess((value) => value || undefined, z.string().optional()),
});

export type Env = z.infer<typeof schema>;

export const loadEnv = (): Env => {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Names only: values may be secrets.
    const names = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Missing or invalid environment variables: ${names}`);
  }
  return parsed.data;
};
