import { z } from "zod";
import { jobTitleSchema } from "./onboarding.js";
import { roleSchema } from "./roles.js";

/**
 * El equipo de un hotel: quién tiene acceso y con qué rol. Lo gestiona la dirección desde
 * Ajustes; nadie entra en un hotel sin una invitación suya.
 */
export const teamMemberSchema = z.object({
  userId: z.uuid(),
  name: z.string(),
  email: z.email(),
  role: roleSchema,
  jobTitle: jobTitleSchema.nullable(),
  /** Eres tú: no puedes quitarte ni cambiarte el rol desde aquí. */
  you: z.boolean(),
});
export type TeamMember = z.infer<typeof teamMemberSchema>;

export const teamInvitationSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  role: roleSchema,
  expiresAt: z.iso.datetime({ offset: true }),
  createdAt: z.iso.datetime({ offset: true }),
  /** Caducó sin usarse: se puede reenviar (nuevo enlace) o anular. */
  expired: z.boolean(),
});
export type TeamInvitation = z.infer<typeof teamInvitationSchema>;

export const teamSchema = z.object({
  members: z.array(teamMemberSchema),
  invitations: z.array(teamInvitationSchema),
});
export type Team = z.infer<typeof teamSchema>;

export const teamInviteSchema = z.object({
  email: z.email().transform((value) => value.toLowerCase()),
  role: roleSchema,
});
export type TeamInviteInput = z.infer<typeof teamInviteSchema>;

export const memberRoleSchema = z.object({ role: roleSchema });
export type MemberRoleInput = z.infer<typeof memberRoleSchema>;
