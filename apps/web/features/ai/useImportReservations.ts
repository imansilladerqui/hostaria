import {
  type ApplyImportResult,
  IMPORT_FIELDS,
  IMPORT_MAX_FILES,
  type ImportCheck,
  type ImportPreview,
  type ImportResult,
  importRoomTypesSchema,
} from "@hostaria/shared";
import { type DragEvent, type FormEvent, useEffect, useState } from "react";
import { useImportRoomTypes } from "@/features/onboarding/useOnboardingQuery";
import { useHotelQuery } from "@/features/planning/usePlanningQuery";
import { useSession } from "@/features/session/useSession";
import { eurosToCents, money } from "@/lib/form";
import { useTranslation } from "@/lib/useTranslation";
import {
  useApplyImport,
  useImportCheck,
  useImportPreview,
  useImportReservations,
} from "./useAiQuery";

/**
 * Capa 2 · traer las reservas del programa anterior. Nada se crea hasta el final:
 * subir el Excel → (si trae tipos de habitación nuevos) decir cuántas habitaciones y a qué
 * precio → revisar qué entendió la IA y qué filas fallan → importar.
 */
export const useImportFlow = (mode: "import" | "check" = "import") => {
  const session = useSession();
  const hotel = useHotelQuery();
  const { t, intl } = useTranslation();
  const preview = useImportPreview();
  const checker = useImportCheck();
  const apply = useApplyImport();
  // Reimportar y revisar: la comparación con lo de aquí, y lo que el hotel elige aplicar.
  const [check, setCheck] = useState<ImportCheck | null>(null);
  const [skipUpdate, setSkipUpdate] = useState<Set<string>>(new Set());
  const [skipCancel, setSkipCancel] = useState<Set<string>>(new Set());
  const [skipRooms, setSkipRooms] = useState<Set<string>>(new Set());
  const [applied, setApplied] = useState<ApplyImportResult | null>(null);
  const reading = preview.isPending || checker.isPending;
  const createTypes = useImportRoomTypes();
  const run = useImportReservations();
  const [open, setOpen] = useState(false);
  // Los archivos se guardan: tras crear los tipos, la IA los vuelve a leer y las filas ya casan.
  const [files, setFiles] = useState<File[]>([]);
  const [data, setData] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [typeErrors, setTypeErrors] = useState<Record<string, string>>({});
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  /** Lee los archivos: vista previa al importar; comparación con lo de aquí al revisar. */
  const read = () => {
    if (!files.length) return;
    if (mode === "check")
      checker.mutate(files, {
        onSuccess: (found) => {
          setCheck(found);
          setData(found.preview);
        },
      });
    else preview.mutate(files, { onSuccess: setData });
  };
  const resetRead = () => {
    preview.reset();
    checker.reset();
  };

  // Con el asistente abierto, un archivo que cae fuera de la caja no lo abre ni lo descarga
  // el navegador: se queda donde estaba.
  useEffect(() => {
    if (!open) return;
    const stop = (event: globalThis.DragEvent) => event.preventDefault();
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
    };
  }, [open]);

  /**
   * Elegidos o soltados: se suman a los que ya había (el mismo nombre no se repite), y se leen
   * al pulsar el botón, así se ve qué se sube. Reservas, huéspedes y habitaciones pueden venir
   * en archivos distintos: la IA dice qué es cada uno.
   */
  const pick = (picked: FileList | null | undefined) => {
    const added = Array.from(picked ?? []);
    if (!added.length) return;
    resetRead();
    const names = new Set(added.map((file) => file.name));
    const merged = [...files.filter((file) => !names.has(file.name)), ...added];
    setFiles(merged.slice(0, IMPORT_MAX_FILES));
    setNotice(
      merged.length > IMPORT_MAX_FILES
        ? t("assistant.import.tooManyFiles", { count: IMPORT_MAX_FILES })
        : null,
    );
  };
  const sizeOf = (bytes: number) =>
    bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} KB`
      : `${(bytes / 1024 / 1024).toFixed(1).replace(".", intl.startsWith("es") ? "," : ".")} MB`;

  const overBox = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    if (!reading) setDragging(true);
  };

  // Fechas de calendario (sin hora): se leen en UTC para que no cambien de día con la zona.
  const day = new Intl.DateTimeFormat(intl, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const date = (iso: string) => day.format(new Date(`${iso}T00:00:00Z`));
  const newTypes = (data?.roomTypes ?? []).filter((type) => !type.known);

  const close = () => {
    setOpen(false);
    setFiles([]);
    setData(null);
    setResult(null);
    setCheck(null);
    setApplied(null);
    setSkipUpdate(new Set());
    setSkipCancel(new Set());
    setSkipRooms(new Set());
    setTypeErrors({});
    setDragging(false);
    setNotice(null);
    resetRead();
  };

  /** Lee cada fila del mini formulario; si algo no vale, lo dice junto a su campo. */
  const submitTypes = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const errors: Record<string, string> = {};
    const types = newTypes.map((type, index) => {
      const rooms = Number(form.get(`rooms-${index}`));
      const priceCents = eurosToCents(String(form.get(`price-${index}`) ?? ""));
      if (!Number.isInteger(rooms) || rooms < 1 || rooms > 500) {
        errors[`rooms-${index}`] = t("assistant.import.roomsInvalid");
      }
      if (!priceCents || priceCents < 100)
        errors[`price-${index}`] = t("assistant.import.priceInvalid");
      return {
        name: type.name,
        rooms,
        priceCents: priceCents ?? 0,
        maxOccupancy: type.maxGuests,
        numbers: type.roomNumbers,
      };
    });
    setTypeErrors(errors);
    const parsed = importRoomTypesSchema.safeParse({ types });
    if (Object.keys(errors).length || !parsed.success || !files.length) return;
    createTypes.mutate(parsed.data, {
      onSuccess: read,
    });
  };

  return {
    visible: session.canEditSettings,
    open,
    start: () => setOpen(true),
    /** Desde el chat: se abre con los archivos ya puestos y empieza a leerlos. */
    openWith: (picked: File[]) => {
      const chosen = picked.slice(0, IMPORT_MAX_FILES);
      resetRead();
      setFiles(chosen);
      setOpen(true);
      preview.mutate(chosen, { onSuccess: setData });
    },
    close,
    step:
      result || applied
        ? ("done" as const)
        : data
          ? newTypes.length
            ? ("types" as const)
            : mode === "check"
              ? ("check" as const)
              : ("review" as const)
          : ("upload" as const),
    reading: reading,
    pick,
    dragging,
    notice,
    /** Los archivos listos para leer, con su tamaño, antes de mandarlos a la IA. */
    ready: files.length
      ? {
          title: t("assistant.import.filesReady", { count: files.length }),
          files: files.map((file) => ({ name: file.name, size: sizeOf(file.size) })),
        }
      : null,
    remove: (name: string) => {
      resetRead();
      setNotice(null);
      setFiles(files.filter((file) => file.name !== name));
    },
    analyze: () => {
      read();
    },
    /** La caja acepta archivos arrastrados: se pinta mientras hay uno encima. */
    drop: {
      onDragEnter: overBox,
      onDragOver: overBox,
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        // Pasar por encima de un hijo de la caja también «sale» de ella: solo cuenta salir de verdad.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        setDragging(false);
        if (!reading) pick(event.dataTransfer.files);
      },
    },
    /** Los tipos que trae el Excel y aún no existen: el mini formulario pide sus cifras. */
    newTypes: newTypes.map((type, index) => ({
      ...type,
      index,
      found: t("assistant.import.typeFound", { count: type.reservations }),
      /** Los números que trae el Excel: el formulario parte de ellos y se crean con ellos. */
      numbersText: type.roomNumbers.length
        ? t("assistant.import.typeNumbers", {
            numbers:
              type.roomNumbers.slice(0, 12).join(", ") + (type.roomNumbers.length > 12 ? "…" : ""),
          })
        : null,
      roomsError: typeErrors[`rooms-${index}`],
      priceError: typeErrors[`price-${index}`],
    })),
    submitTypes,
    savingTypes: createTypes.isPending || reading,
    /** Qué columna del Excel fue a cada campo, para que el hotel compruebe que la IA acertó. */
    mapping: IMPORT_FIELDS.map((field) => ({
      field,
      label: t(`assistant.import.field.${field}`),
      column: data?.mapping[field] ?? null,
    })),
    rows: (data?.rows ?? []).map((row) => ({
      ...row,
      arrival: date(row.checkIn),
      departure: date(row.checkOut),
      total: money(row.totalCents, hotel.data?.currency, intl),
    })),
    rejected: data?.rejected ?? [],
    /** De dónde salen las reservas: la pestaña que eligió la IA y las que dejó de lado. */
    sheetText: data
      ? t("assistant.import.sheet", {
          // Con varios archivos la pestaña viene como «archivo › pestaña»: el archivo ya va aparte.
          sheet: data.sheet.name.split(" › ").at(-1) ?? data.sheet.name,
          file: data.sheet.file,
        })
      : "",
    /** Los otros archivos o pestañas que la IA entendió y juntó con las reservas. */
    extrasText: [
      data?.guestsSheet
        ? t("assistant.import.guestsSheet", {
            sheet: data.guestsSheet.name,
            count: data.guestsSheet.matched,
          })
        : null,
      data?.roomsSheet
        ? t("assistant.import.roomsSheet", {
            sheet: data.roomsSheet.name,
            count: data.roomsSheet.rooms,
          })
        : null,
    ].filter((line): line is string => line !== null),
    otherSheetsText: data?.otherSheets.length
      ? t("assistant.import.otherSheets", { sheets: data.otherSheets.join(", ") })
      : null,
    ignoredText: [
      data?.ignored.cancelled
        ? t("assistant.import.cancelled", { count: data.ignored.cancelled })
        : null,
      data?.ignored.totals ? t("assistant.import.totals", { count: data.ignored.totals }) : null,
    ].filter((line): line is string => line !== null),
    importing: run.isPending,
    confirm: () => {
      if (data?.rows.length) run.mutate(data.rows, { onSuccess: setResult });
    },
    result,
    ...reviewOf(check, { skipUpdate, skipCancel, skipRooms }, (next) => {
      if (next.skipUpdate) setSkipUpdate(next.skipUpdate);
      if (next.skipCancel) setSkipCancel(next.skipCancel);
      if (next.skipRooms) setSkipRooms(next.skipRooms);
    }),
    /** Cada reserva que no coincide, con sus diferencias ya escritas para leerlas. */
    changed: (check?.reservations.changed ?? []).map((item) => ({
      ...item,
      href: `/reservas/${item.id}`,
      stay: `${date(item.checkIn)} – ${date(item.checkOut)}`,
      lines: item.changes.map((change) => {
        const show = (value: string) =>
          change.field === "checkIn" || change.field === "checkOut"
            ? date(value)
            : change.field === "totalCents"
              ? money(Number(value), hotel.data?.currency, intl)
              : value;
        return {
          field: change.field,
          label: t(`reimport.field.${change.field}`),
          system: show(change.system),
          file: show(change.file),
        };
      }),
    })),
    /** Canceladas en el archivo, o aquí y no en el archivo: con su enlace y sus fechas. */
    listed: (items: ImportCheck["reservations"]["cancelled"]) =>
      items.map((item) => ({
        ...item,
        href: `/reservas/${item.id}`,
        stay: `${date(item.checkIn)} – ${date(item.checkOut)}`,
      })),
    applying: apply.isPending,
    applied,
    apply: () => {
      if (!check) return;
      apply.mutate(
        {
          rows: check.preview.rows,
          update: check.reservations.changed
            .map((item) => item.id)
            .filter((id) => !skipUpdate.has(id)),
          cancel: check.reservations.cancelled
            .map((item) => item.id)
            .filter((id) => !skipCancel.has(id)),
          createRooms: check.rooms.missing
            .filter((room) => !skipRooms.has(room.number))
            .map(({ number, roomTypeId }) => ({ number, roomTypeId })),
        },
        { onSuccess: setApplied },
      );
    },
  };
};

export type ImportFlowState = ReturnType<typeof useImportFlow>;

type Skips = { skipUpdate: Set<string>; skipCancel: Set<string>; skipRooms: Set<string> };

/** Lo que la revisión enseña y deja elegir: todo marcado, salvo lo que el hotel desmarca. */
const reviewOf = (check: ImportCheck | null, skips: Skips, set: (next: Partial<Skips>) => void) => {
  const toggle = (key: keyof Skips, id: string) => {
    const next = new Set(skips[key]);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    set({ [key]: next });
  };
  return {
    check,
    keeps: {
      update: (id: string) => !skips.skipUpdate.has(id),
      cancel: (id: string) => !skips.skipCancel.has(id),
      room: (number: string) => !skips.skipRooms.has(number),
    },
    toggleUpdate: (id: string) => toggle("skipUpdate", id),
    toggleCancel: (id: string) => toggle("skipCancel", id),
    toggleRoom: (number: string) => toggle("skipRooms", number),
  };
};
