import { z } from "zod";

/**
 * Roles dentro de un hotel. Un usuario tiene un rol por hotel (tabla memberships),
 * no un rol global: la misma persona podría dirigir un hotel y trabajar en recepción en otro.
 */
export const ROLES = ["owner", "reception", "housekeeping"] as const;

export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;
