import { importRoomTypesSchema } from "@hostaria/shared";
import { type FormEvent, useState } from "react";
import { eurosToCents } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import { useImportRoomTypes } from "./useOnboardingQuery";

/** Hasta 30 tipos: lo mismo que acepta la API de una vez. */
const MAX_TYPES = 30;

/**
 * Capa 2 · «No tengo reservas todavía». Un hotel recién abierto no tiene Excel que importar:
 * escribe sus tipos a mano, con lo mismo que pide el mini formulario de la importación
 * (nombre, cuántas habitaciones, precio y personas). Usa la misma API: un solo camino.
 */
export const useManualRoomTypes = () => {
  const { t } = useTranslation();
  const create = useImportRoomTypes();
  const [open, setOpen] = useState(false);
  // Cada fila del formulario tiene una clave estable: React no confunde los campos al quitar una.
  const [rows, setRows] = useState<number[]>([0]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const found: Record<string, string> = {};
    const types = rows.map((key) => {
      const name = String(form.get(`name-${key}`) ?? "").trim();
      const rooms = Number(form.get(`rooms-${key}`));
      const priceCents = eurosToCents(String(form.get(`price-${key}`) ?? ""));
      const maxOccupancy = Number(form.get(`guests-${key}`));
      if (name.length < 1) found[`name-${key}`] = t("welcome.manual.nameInvalid");
      if (!Number.isInteger(rooms) || rooms < 1 || rooms > 500) {
        found[`rooms-${key}`] = t("assistant.import.roomsInvalid");
      }
      if (!priceCents || priceCents < 100)
        found[`price-${key}`] = t("assistant.import.priceInvalid");
      if (!Number.isInteger(maxOccupancy) || maxOccupancy < 1 || maxOccupancy > 12) {
        found[`guests-${key}`] = t("welcome.manual.guestsInvalid");
      }
      return { name, rooms, priceCents: priceCents ?? 0, maxOccupancy };
    });
    setErrors(found);
    const parsed = importRoomTypesSchema.safeParse({ types });
    if (Object.keys(found).length || !parsed.success) return;
    create.mutate(parsed.data, {
      onSuccess: () => {
        formElement.reset();
        setRows([0]);
        setOpen(false);
      },
    });
  };

  return {
    open,
    toggle: () => setOpen((current) => !current),
    rows: rows.map((key) => ({
      key,
      errors: {
        name: errors[`name-${key}`],
        rooms: errors[`rooms-${key}`],
        price: errors[`price-${key}`],
        guests: errors[`guests-${key}`],
      },
    })),
    canAdd: rows.length < MAX_TYPES,
    add: () => setRows((current) => [...current, Math.max(...current) + 1]),
    remove: (key: number) =>
      setRows((current) => (current.length > 1 ? current.filter((item) => item !== key) : current)),
    submit,
    saving: create.isPending,
  };
};

export type ManualRoomTypesState = ReturnType<typeof useManualRoomTypes>;
