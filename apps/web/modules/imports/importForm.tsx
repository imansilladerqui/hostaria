"use client";

import { AiNote, Button, SelectField, TextField } from "@hostaria/design-system";
import { type ChangeEvent, useState } from "react";
import { api } from "@/lib/api";
import { Waiting } from "@/lib/waiting";

export const KINDS = { rooms: "Rooms", guests: "Guests", bookings: "Bookings" };
export type Kind = keyof typeof KINDS;

const FIELDS: Record<Kind, [field: string, label: string, required?: boolean][]> = {
  rooms: [
    ["number", "Room number", true],
    ["category", "Category", true],
    ["price", "Price per night"],
    ["floor", "Floor"],
  ],
  guests: [
    ["name", "Name", true],
    ["email", "Email"],
    ["phone", "Phone"],
    ["country", "Country"],
    ["document", "ID document"],
  ],
  bookings: [
    ["name", "Guest name", true],
    ["room", "Room", true],
    ["checkIn", "Check-in", true],
    ["checkOut", "Check-out", true],
    ["price", "Price per night"],
    ["email", "Email"],
    ["phone", "Phone"],
    ["country", "Country"],
    ["document", "ID document"],
  ],
};

/** Below what the server takes. */
const MAX_CHARS = 80_000;

export type Added = Record<string, string[]>;
export const counted = (added: Added) =>
  Object.entries(added)
    .filter(([, names]) => names.length > 0)
    .map(([what, names]) => `${names.length} ${what}`)
    .join(", ") || "nothing new";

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
      setError(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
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
      if (next.content.length > MAX_CHARS) throw new Error("The file is too big: split it");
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
        label="CSV file, up to 200 rows"
        type="file"
        accept=".csv,text/csv"
        onChange={chosen}
      />
      {working && !columns ? <Waiting /> : null}
      {columns ? (
        <>
          {columns.by === "ai" ? (
            <AiNote>
              hostar.ia chose the columns from their headers, without reading your data. Check them.
            </AiNote>
          ) : null}
          <SelectField
            label="The file lists"
            value={columns.kind}
            onChange={(event) => change({ kind: event.target.value as Kind, mapping: {} })}
          >
            {Object.entries(KINDS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
          <div className="grid gap-group sm:grid-cols-2">
            {FIELDS[columns.kind].map(([field, label, required]) => (
              <SelectField
                key={`${columns.kind}-${field}`}
                label={required ? label : `${label}, optional`}
                value={columns.mapping[field] ?? ""}
                onChange={(event) => {
                  const { [field]: _, ...mapping } = columns.mapping;
                  const column = event.target.value;
                  change({ mapping: column ? { ...mapping, [field]: column } : mapping });
                }}
              >
                <option value="">Not in the file</option>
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
            From {preview.total} rows: <b>{counted(preview.added)}</b>. What is already there stays
            as it is.
          </p>
        ) : null}
      </div>
      {preview?.problems.length ? (
        <div role="alert" className="text-danger">
          <p>Fix these in the file and choose it again:</p>
          <ul className="max-h-40 overflow-y-auto text-small">
            {preview.problems.map((problem) => (
              <li key={problem}>{problem}</li>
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
          Import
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
          Check the file
        </Button>
      )}
    </div>
  );
};
