import type { Guest } from "@hostaria/shared";
import type { Translate } from "@/lib/i18n";

/**
 * Cómo se enseña el documento de una persona: «DNI 12345678Z»; «Sin documento» si ya pasó el
 * check-in sin él (un menor); y si no tiene ni nacionalidad, la ficha vino de una reserva
 * importada y sus datos llegan en el check-in. Anonimizada: pasó el plazo legal (3 años).
 */
export const documentLabel = (
  guest: Pick<Guest, "documentType" | "documentNumber" | "nationality" | "anonymized">,
  t: Translate,
) =>
  guest.anonymized
    ? t("guests.anonymized")
    : guest.documentType
      ? `${t(`document.${guest.documentType}`)} ${guest.documentNumber}`
      : guest.nationality
        ? t("checkIn.noDocument")
        : t("guests.pendingCheckIn");
