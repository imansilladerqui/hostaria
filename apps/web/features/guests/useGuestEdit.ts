import { guestFullName } from "@hostaria/shared";
import { useState } from "react";
import type { FieldErrors } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import {
  fromGuest,
  parseGuestEdit,
  type TravellerField,
  type TravellerValues,
} from "./travellerForm";
import { useGuestQuery, useUpdateGuest } from "./useGuestsQuery";

/**
 * Capa 2 · editar la ficha de un huésped desde Huéspedes: completar el DNI de una reserva
 * importada o corregir un dato. Lo escrito se guarda aparte de la ficha leída: hasta que
 * tocas algo, el formulario enseña lo que hay.
 */
export const useGuestEdit = () => {
  const { t } = useTranslation();
  const [id, setId] = useState<string | null>(null);
  const [edits, setEdits] = useState<Partial<TravellerValues>>({});
  const [errors, setErrors] = useState<FieldErrors<TravellerField>>({});
  const guest = useGuestQuery(id);
  const update = useUpdateGuest();
  const values = guest.data ? { ...fromGuest(guest.data), ...edits } : null;

  const close = () => {
    setId(null);
    setEdits({});
    setErrors({});
  };

  return {
    open: id !== null,
    title: guest.data ? t("guests.editTitle", { name: guestFullName(guest.data) }) : "",
    loading: guest.isPending,
    values,
    errors,
    saving: update.isPending,
    start: (guestId: string) => setId(guestId),
    close,
    set: (field: TravellerField, value: string) => {
      setEdits((current) => ({
        ...current,
        [field]: value,
        // Sin tipo de documento no hay número.
        ...(field === "documentType" && !value ? { documentNumber: "" } : {}),
      }));
      setErrors((current) => ({ ...current, [field]: undefined }));
    },
    submit: () => {
      if (!id || !values) return;
      const parsed = parseGuestEdit(values, t);
      if (!parsed.ok) return setErrors(parsed.errors);
      update.mutate({ id, patch: parsed.data }, { onSuccess: close });
    },
  };
};

export type GuestEditState = ReturnType<typeof useGuestEdit>;
