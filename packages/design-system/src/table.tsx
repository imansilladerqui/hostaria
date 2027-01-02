"use client";

import { type ReactNode, useEffect, useId, useState } from "react";
import { Spark } from "./brand.js";
import { Button } from "./button.js";
import { useT } from "./language.js";
import { SelectField } from "./select.js";

type Value = string | number | Date;

export type Column<Row> = {
  /** Unique within the table. */
  key: string;
  header: string;
  /** What the column sorts and filters by. */
  value: (row: Row) => Value;
  /** What the cell shows, when it is not just the value. */
  render?: (row: Row) => ReactNode;
  sortable?: boolean;
  /**
   * `text`: contains. `select`: one of the values present. `range`: between two numbers or two
   * days, depending on what `value` returns.
   */
  filter?: "text" | "select" | "range";
};

export type Sort = { key: string; direction: "asc" | "desc" };

export type TableProps<Row> = {
  /** Names the table for screen readers. */
  caption: string;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  /** Rows on a page: longer lists are split. */
  pageSize?: number;
  initialSort?: Sort;
  /** Shown when there are no rows at all. */
  empty?: string;
  /** What to do about it: a button or a link, under the message. */
  emptyAction?: ReactNode;
  /** Text filters already typed in, by column key: for arriving from a search. */
  initialFilters?: Record<string, string>;
};

type Filter = { is?: string; from?: string; to?: string };

const FIELD =
  "h-control min-w-0 rounded-control border border-line-strong bg-surface px-item text-ink";

const compare = (a: Value, b: Value) =>
  typeof a === "string" || typeof b === "string"
    ? String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" })
    : Number(a) - Number(b);

/** A day typed in a date field covers all of it, in the reader's time zone. */
const bound = (value: Value, typed: string, edge: "from" | "to") =>
  value instanceof Date
    ? new Date(`${typed}T${edge === "from" ? "00:00:00" : "23:59:59.999"}`).getTime()
    : Number(typed);

const matches = <Row,>(row: Row, column: Column<Row>, { is, from, to }: Filter) => {
  const value = column.value(row);
  if (column.filter === "text") {
    return String(value)
      .toLocaleLowerCase()
      .includes((is ?? "").trim().toLocaleLowerCase());
  }
  if (column.filter === "select") return !is || String(value) === is;
  return (
    (!from || Number(value) >= bound(value, from, "from")) &&
    (!to || Number(value) <= bound(value, to, "to"))
  );
};

const nextSort = (sort: Sort | undefined, key: string): Sort | undefined => {
  if (sort?.key !== key) return { key, direction: "asc" };
  return sort.direction === "asc" ? { key, direction: "desc" } : undefined;
};

/** Up or down once sorted; faint until then, to show the column can be. */
const Chevron = ({ direction }: { direction?: Sort["direction"] }) => (
  <svg
    viewBox="0 0 24 24"
    width={14}
    height={14}
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={direction ? "text-action-ink" : "opacity-35"}
  >
    <path d={direction === "asc" ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
  </svg>
);

const Filters = <Row,>({
  columns,
  rows,
  filters,
  onChange,
}: {
  columns: Column<Row>[];
  rows: Row[];
  filters: Record<string, Filter>;
  onChange: (key: string, filter: Filter) => void;
}) => {
  const t = useT();
  const id = useId();
  const field = (key: string, label: string, control: (id: string) => ReactNode) => (
    <div key={key} className="flex min-w-0 flex-col gap-near">
      <label htmlFor={`${id}-${key}`} className="text-small font-medium text-subtle">
        {label}
      </label>
      {control(`${id}-${key}`)}
    </div>
  );

  return (
    <div className="flex flex-wrap gap-item">
      {columns.flatMap((column) => {
        const current = filters[column.key] ?? {};
        const name = column.header.toLocaleLowerCase();
        const set = (change: Filter) => onChange(column.key, { ...current, ...change });
        if (column.filter === "text") {
          return field(column.key, t("ds.filterBy", { name }), (inputId) => (
            <input
              id={inputId}
              type="search"
              autoComplete="off"
              value={current.is ?? ""}
              onChange={(event) => set({ is: event.target.value })}
              className={FIELD}
            />
          ));
        }
        if (column.filter === "select") {
          const options = [...new Set(rows.map((row) => String(column.value(row))))].sort();
          return (
            <SelectField
              key={column.key}
              label={t("ds.filterBy", { name })}
              value={current.is ?? ""}
              onChange={(event) => set({ is: event.target.value })}
            >
              <option value="">{t("ds.all")}</option>
              {options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </SelectField>
          );
        }
        if (column.filter === "range") {
          const first = rows[0];
          const type = first && column.value(first) instanceof Date ? "date" : "number";
          return (["from", "to"] as const).map((edge) =>
            field(
              `${column.key}-${edge}`,
              t(edge === "from" ? "ds.rangeFrom" : "ds.rangeTo", { column: column.header }),
              (inputId) => (
                <input
                  id={inputId}
                  type={type}
                  value={current[edge] ?? ""}
                  onChange={(event) => set({ [edge]: event.target.value })}
                  className={FIELD}
                />
              ),
            ),
          );
        }
        return [];
      })}
    </div>
  );
};

/** As long as `animate-dissolve` takes. */
const LEAVING_MS = 700;

/** The rows, plus those just removed, which stay where they were while they dissolve. */
const useLeaving = <Row,>(rows: Row[], rowKey: (row: Row) => string) => {
  const [seen, setSeen] = useState(rows);
  const [leaving, setLeaving] = useState<{ row: Row; at: number }[]>([]);
  if (seen !== rows) {
    const kept = new Set(rows.map(rowKey));
    const gone = seen.map((row, at) => ({ row, at })).filter(({ row }) => !kept.has(rowKey(row)));
    const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    setSeen(rows);
    // A list built anew with the same rows changes nothing: it must not start the wait again.
    const back = leaving.some(({ row }) => kept.has(rowKey(row)));
    if ((!still && gone.length) || back) {
      setLeaving((now) => [
        ...now.filter(({ row }) => !kept.has(rowKey(row))),
        ...(still ? [] : gone),
      ]);
    }
  }
  useEffect(() => {
    if (!leaving.length) return;
    const timer = setTimeout(() => setLeaving([]), LEAVING_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  const all = [...rows];
  for (const { row, at } of leaving) all.splice(at, 0, row);
  return { all, gone: new Set(leaving.map(({ row }) => rowKey(row))) };
};

/**
 * Rows and columns, with optional sorting, filtering and pages. It works on the rows it is given.
 * On narrow screens each row becomes a block.
 */
export const Table = <Row,>({
  caption,
  columns,
  rows,
  rowKey,
  pageSize = 20,
  initialSort,
  empty: emptyText,
  emptyAction,
  initialFilters,
}: TableProps<Row>) => {
  const t = useT();
  const empty = emptyText ?? t("ds.nothingHereYet");
  const [sort, setSort] = useState(initialSort);
  const [filters, setFilters] = useState<Record<string, Filter>>(() =>
    Object.fromEntries(Object.entries(initialFilters ?? {}).map(([key, is]) => [key, { is }])),
  );
  const [page, setPage] = useState(0);
  const { all, gone } = useLeaving(rows, rowKey);

  if (all.length === 0) {
    return (
      <div className="flex flex-col items-center gap-item rounded-panel border border-dashed border-line-strong px-group py-page text-center">
        <span className="text-ai">
          <Spark />
        </span>
        <p className="text-muted">{empty}</p>
        {emptyAction}
      </div>
    );
  }

  const filtered = all.filter((row) =>
    columns.every((column) => !column.filter || matches(row, column, filters[column.key] ?? {})),
  );
  const sorted = columns.find((column) => column.key === sort?.key);
  if (sorted) {
    const sign = sort?.direction === "desc" ? -1 : 1;
    filtered.sort((a, b) => sign * compare(sorted.value(a), sorted.value(b)));
  }
  const size = pageSize;
  const pages = Math.max(Math.ceil(filtered.length / size), 1);
  // Rows can disappear under the reader's feet.
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * size, (current + 1) * size);

  return (
    <div className="flex min-w-0 flex-col gap-item">
      {columns.some((column) => column.filter) ? (
        <Filters
          columns={columns}
          rows={rows}
          filters={filters}
          onChange={(key, filter) => {
            setFilters((all) => ({ ...all, [key]: filter }));
            setPage(0);
          }}
        />
      ) : null}
      <table className="w-full border-collapse text-left max-md:block">
        <caption className="sr-only">{caption}</caption>
        <thead className="max-md:block">
          <tr className="border-b border-line text-muted max-md:flex max-md:flex-wrap max-md:gap-x-group">
            {columns.map((column) => {
              const direction = sort?.key === column.key ? sort.direction : undefined;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={
                    direction ? (direction === "asc" ? "ascending" : "descending") : undefined
                  }
                  className={`py-tight pr-group font-medium md:first:pl-near ${column.sortable ? "" : "max-md:sr-only"}`}
                >
                  {column.sortable ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSort(nextSort(sort, column.key));
                        setPage(0);
                      }}
                      className="inline-flex min-h-control cursor-pointer items-center gap-tight rounded-control font-medium hover:text-ink"
                    >
                      {column.header}
                      <Chevron direction={direction} />
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="max-md:block">
          {visible.map((row) => (
            <tr
              key={rowKey(row)}
              // On its way out: neither read nor pressed.
              inert={gone.has(rowKey(row))}
              aria-hidden={gone.has(rowKey(row)) || undefined}
              className={`${gone.has(rowKey(row)) ? "animate-dissolve " : ""}border-b border-line transition-colors last:border-b-0 hover:bg-ground max-md:mb-item max-md:flex max-md:flex-col max-md:gap-near max-md:rounded-panel max-md:border max-md:p-group max-md:last:border-b`}
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  // On a phone each row is a card, and each value says what it is.
                  data-label={column.header}
                  className="wrap-anywhere md:py-item md:pr-group md:first:pl-near max-md:flex max-md:items-center max-md:justify-between max-md:gap-group max-md:text-right max-md:before:shrink-0 max-md:before:text-small max-md:before:text-muted max-md:before:content-[attr(data-label)]"
                >
                  {column.render ? column.render(row) : String(column.value(row) ?? "") || "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {filtered.length === 0 ? <p className="text-muted">{t("ds.noRowsMatchTheFilters")}</p> : null}
      {filtered.length > size ? (
        <nav
          aria-label={t("ds.pages", { caption })}
          className="flex flex-wrap items-center gap-item"
        >
          <span aria-live="polite" className="text-muted">
            {current * size + 1}–{current * size + visible.length} {t("ds.of")} {filtered.length}
          </span>
          <Button disabled={current === 0} onClick={() => setPage(current - 1)}>
            {t("ds.previous")}
          </Button>
          <Button disabled={current === pages - 1} onClick={() => setPage(current + 1)}>
            {t("ds.next")}
          </Button>
        </nav>
      ) : null}
    </div>
  );
};
