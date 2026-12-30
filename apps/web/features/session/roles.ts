import type { Role } from "@hostaria/shared";
import type { TranslationKey } from "@/lib/i18n";

/** La clave del nombre de cada rol en pantalla (lib/i18n.ts). */
export const ROLE_KEYS: Record<Role, TranslationKey> = {
  owner: "role.owner",
  reception: "role.reception",
  housekeeping: "role.housekeeping",
};
