import { parseArgs } from "node:util";
import { jobTitleSchema } from "@hostaria/shared";
import { z } from "zod";
import { LoginThrottle } from "../auth/loginThrottle.js";
import { CliError, confirmTarget, runCli } from "../config/cli.js";
import { loadEnv } from "../config/env.js";
import { createDatabase, createPool } from "../db/client.js";
import { PlatformSettingsService } from "../platform/platformSettings.service.js";
import { InvitationsService } from "./invitations.service.js";

/**
 * Crea un enlace de alta para un hotel nuevo sin mandar correo: para el primer
 * hotel, o si el correo falla. Lo normal es invitar desde la consola (/plataforma), que manda
 * el correo. Dar de alta hoteles no es algo que un hotel pueda hacer.
 *
 *   pnpm --filter @hostaria/api invite --email ana@hotelmar.es --cargo gerente --hotel "Hotel Mar"
 *
 * El enlace sale UNA vez por pantalla: en la base solo queda su hash.
 * El token va detrás de «#»: esa parte de la URL no se envía nunca a ningún servidor.
 */
const CARGOS = { dueno: "owner", dueño: "owner", gerente: "manager" } as const;

const USAGE =
  'Uso: pnpm invite --email ana@hotel.es [--cargo dueno|gerente] [--hotel "Nombre"] [--nota "..."]';

await runCli(async () => {
  let values: { email?: string; cargo?: string; hotel?: string; nota?: string };
  try {
    ({ values } = parseArgs({
      options: {
        email: { type: "string" },
        cargo: { type: "string", default: "dueno" },
        hotel: { type: "string" },
        nota: { type: "string" },
      },
    }));
  } catch {
    throw new CliError(USAGE);
  }

  const email = z.email().safeParse(values.email);
  const jobTitle = jobTitleSchema.safeParse(CARGOS[values.cargo as keyof typeof CARGOS]);
  const hotel = z.string().trim().min(2).max(120).optional().safeParse(values.hotel);
  const note = z.string().trim().max(500).optional().safeParse(values.nota);
  if (!email.success || !jobTitle.success || !hotel.success || !note.success) {
    throw new CliError(USAGE);
  }

  const env = loadEnv();
  await confirmTarget(env.DATABASE_URL);
  const pool = createPool(env.DATABASE_URL);
  try {
    const db = createDatabase(pool);
    const service = new InvitationsService(db, new LoginThrottle());
    const { invitationTtlDays } = await new PlatformSettingsService(db).get();
    const { token, expiresAt } = await service.createHotel(
      { email: email.data, jobTitle: jobTitle.data, hotelName: hotel.data, note: note.data },
      invitationTtlDays,
    );
    console.log(
      `Enlace de alta para ${email.data} (caduca el ${expiresAt.toLocaleDateString("es-ES")}):`,
    );
    console.log(`${env.WEB_ORIGIN}/alta#${token}`);
  } finally {
    await pool.end();
  }
});
