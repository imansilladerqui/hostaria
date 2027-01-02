"use client";

import { AiNote, Button, SelectField, TextField } from "@hostaria/design-system";
import { type ChangeEvent, useState } from "react";
import { api } from "@/lib/api";
import type { Key, T } from "@/lib/i18n";
import { useT } from "@/lib/i18n";
import { said } from "@/lib/say";
import { Waiting } from "@/lib/waiting";

export const KINDS = {
  rooms: "imports.rooms",
  guests: "imports.guests",
  bookings: "imports.bookings",
} as const;
export type Kind = keyof typeof KINDS;

const FIELDS: Record<Kind, [field: string, label: Key, required?: boolean][]> = {
  rooms: [
    ["number", "imports.roomNumber", true],
    ["category", "imports.category", true],
    ["price", "imports.pricePerNight"],
    ["floor", "imports.floor"],
  ],
  guests: [
    ["name", "imports.name", true],
    ["email", "imports.email"],
    ["phone", "imports.phone"],
    ["country", "imports.country"],
    ["document", "imports.idDocument"],
  ],
  bookings: [
    ["name", "imports.guestName", true],
    ["room", "imports.room", true],
    ["checkIn", "imports.checkIn", true],
    ["checkOut", "imports.checkOut", true],
    ["price", "imports.pricePerNight"],
    ["email", "imports.email"],
    ["phone", "imports.phone"],
    ["country", "imports.country"],
    ["document", "imports.idDocument"],
  ],
};

/** Below what the server takes. */
const MAX_CHARS = 80_000;

export type Added = Record<string, string[]>;
const COUNTS = {
  categories: "common.countCategories",
  rooms: "common.countRooms",
  guests: "common.countGuests",
  bookings: "common.countBookings",
} as const;
export const counted = (added: Added, t: T) =>
  Object.entries(added)
    .filter(([, names]) => names.length > 0)
    .map(([what, names]) =>
      what in COUNTS
        ? t(COUNTS[what as keyof typeof COUNTS], { count: names.length })
        : `${names.length} ${what}`,
    )
    .join(", ") || t("imports.nothingNew");

type File = { fileName: string; content: string };
type Columns = { columns: string[]; kind: Kind; mapping: Record<string, string>; by: string };
type Preview = { total: number; problems: string[]; added: Added | null };

/** Excel still saves some files in the old Western European encoding. */
const textOf = async (file: Blob) => {
  const bytes = await file.arrayBuffer();
  const text = new TextDecoder().decode(bytes);
  return text.includes("\uFFFD") ? new TextDecoder("windows-1252").decode(bytes) : text;
};

/** A file, what each column is, what it would add, and only then adding it. */
export const ImportForm = ({
  path,
  busy,
  onImport,
}: {
  path: string;
  busy: boolean;
  onImport: (body: object) => void;
}) => {
  const t = useT();
  const [file, setFile] = useState<File>();
  const [columns, setColumns] = useState<Columns>();
  const [preview, setPreview] = useState<Preview>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string>();

  const attempt = async (work: () => Promise<void>) => {
    setWorking(true);
    setError(undefined);
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("imports.somethingWentWrongTryAgain"));
    }
    setWorking(false);
  };

  const chosen = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    setColumns(undefined);
    setPreview(undefined);
    setFile(undefined);
    if (!picked) return;
    void attempt(async () => {
      const next = { fileName: picked.name, content: await textOf(picked) };
      if (next.content.length > MAX_CHARS) throw new Error(t("imports.theFileIsTooBig"));
      setColumns(await api<Columns>(`${path}/suggest`, "POST", next));
      setFile(next);
    });
  };

  const change = (next: Partial<Columns>) => {
    setPreview(undefined);
    setColumns((now) => now && { ...now, ...next });
  };

  const body = file && columns && { ...file, kind: columns.kind, mapping: columns.mapping };

  return (
    <div className="grid gap-group">
      <TextField
        label={t("imports.csvFileUpTo200")}
        type="file"
        accept=".csv,text/csv"
        onChange={chosen}
      />
      {working && !columns ? <Waiting /> : null}
      {columns ? (
        <>
          {columns.by === "ai" ? <AiNote>{t("imports.hostarIaChoseTheColumns")}</AiNote> : null}
          <SelectField
            label={t("imports.theFileLists")}
            value={columns.kind}
            onChange={(event) => change({ kind: event.target.value as Kind, mapping: {} })}
          >
            {Object.entries(KINDS).map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </SelectField>
          <div className="grid gap-group sm:grid-cols-2">
            {FIELDS[columns.kind].map(([field, label, required]) => (
              <SelectField
                key={`${columns.kind}-${field}`}
                label={required ? t(label) : t("imports.optional", { label: t(label) })}
                value={columns.mapping[field] ?? ""}
                onChange={(event) => {
                  const { [field]: _, ...mapping } = columns.mapping;
                  const column = event.target.value;
                  change({ mapping: column ? { ...mapping, [field]: column } : mapping });
                }}
              >
                <option value="">{t("imports.notInTheFile")}</option>
                {columns.columns.map((column) => (
                  <option key={column} value={column}>
                    {column}
                  </option>
                ))}
              </SelectField>
            ))}
          </div>
        </>
      ) : null}
      <div role="status">
        {preview?.added ? (
          <p>
            {t("imports.from")} {preview.total} {t("imports.rows")}{" "}
            <b>{counted(preview.added, t)}</b>
            {t("imports.whatIsAlreadyThereStays")}
          </p>
        ) : null}
      </div>
      {preview?.problems.length ? (
        <div role="alert" className="text-danger">
          <p>{t("imports.fixTheseInTheFile")}</p>
          <ul className="max-h-40 overflow-y-auto text-small">
            {preview.problems.map((problem) => (
              <li key={problem}>{said(problem)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      {preview?.added ? (
        <Button
          variant="primary"
          className="justify-self-end"
          busy={busy}
          onClick={() => onImport(body as object)}
        >
          {t("imports.import")}
        </Button>
      ) : (
        <Button
          variant="primary"
          className="justify-self-end"
          busy={working}
          disabled={!body}
          onClick={() =>
            attempt(async () => setPreview(await api<Preview>(`${path}/preview`, "POST", body)))
          }
        >
          {t("imports.checkTheFile")}
        </Button>
      )}
    </div>
  );
};
