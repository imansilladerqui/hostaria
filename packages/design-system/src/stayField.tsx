"use client";

import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { useLocale, useT } from "./language.js";

export type StayFieldProps = {
  label: string;
  /** Names of the two dates in the form, written as YYYY-MM-DD. */
  checkInName: string;
  checkOutName: string;
  defaultCheckIn: string;
  defaultCheckOut: string;
  /** The first day a stay may start. Without one, any day. */
  min?: string;
  /** Most nights a stay may last. */
  maxNights?: number;
  className?: string;
};

// Dates are plain days: counting them in UTC keeps them from moving with the viewer's timezone.
const at = (date: string) => new Date(`${date}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (date: string, days: number) => {
  const next = at(date);
  next.setUTCDate(next.getUTCDate() + days);
  return iso(next);
};
const addMonths = (date: string, months: number) => {
  const next = at(date);
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + months);
  return iso(next);
};
const nightsBetween = (from: string, to: string) =>
  (at(to).getTime() - at(from).getTime()) / 86_400_000;

const formats = (locale: string) => {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...options });
  return {
    SHORT: format({ weekday: "short", day: "numeric", month: "short", year: "numeric" }),
    LONG: format({ weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    MONTH: format({ month: "long", year: "numeric" }),
  };
};
const WEEKDAYS = ["ds.mo", "ds.tu", "ds.we", "ds.th", "ds.fr", "ds.sa", "ds.su"] as const;
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

const Arrow = ({ back }: { back?: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    width={18}
    height={18}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={back ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
  </svg>
);
const NAV =
  "flex size-control-sm cursor-pointer items-center justify-center rounded-control text-subtle hover:bg-ground hover:text-ink disabled:pointer-events-none disabled:opacity-30";

/**
 * The nights of a stay: check-in and check-out picked on one calendar. It opens under the field,
 * so it is never cut off inside a modal.
 */
export const StayField = ({
  label,
  checkInName,
  checkOutName,
  defaultCheckIn,
  defaultCheckOut,
  min,
  maxNights = 365,
  className = "",
}: StayFieldProps) => {
  const t = useT();
  const { SHORT, LONG, MONTH } = formats(useLocale());
  const id = useId();
  const [stay, setStay] = useState({ from: defaultCheckIn, to: defaultCheckOut });
  const [open, setOpen] = useState(false);
  /** The check-in just picked, while the check-out is still to come. */
  const [start, setStart] = useState<string>();
  /** The day the keyboard is on; its month is the one shown. */
  const [cursor, setCursor] = useState(defaultCheckIn);
  /** The day under the pointer, to show the stay it would make. */
  const [hover, setHover] = useState<string>();
  const moved = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: focus follows the cursor
  useEffect(() => {
    if (!open || !moved.current) return;
    moved.current = false;
    grid.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus();
  }, [open, cursor]);

  const go = (date: string) => {
    moved.current = true;
    setCursor(min && date < min ? min : date);
  };
  const close = () => {
    setOpen(false);
    setStart(undefined);
    trigger.current?.focus();
  };
  const toggle = () => {
    if (open) return close();
    setOpen(true);
    go(stay.from);
  };

  const isOff = (date: string) =>
    start && date > start
      ? nightsBetween(start, date) > maxNights
      : min !== undefined && date < min;
  const pick = (date: string) => {
    setCursor(date);
    setHover(undefined);
    if (!start || date <= start) return setStart(date);
    // Stays open, so the nights picked can be seen.
    setStay({ from: start, to: date });
    setStart(undefined);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      // Only the calendar closes, not the modal around it.
      event.preventDefault();
      event.stopPropagation();
      return close();
    }
    const step = STEPS[event.key];
    if (step) go(addDays(cursor, step));
    else if (event.key === "PageUp") go(addMonths(cursor, -1));
    else if (event.key === "PageDown") go(addMonths(cursor, 1));
    else return;
    event.preventDefault();
  };

  const first = `${cursor.slice(0, 7)}-01`;
  const blanks = (at(first).getUTCDay() + 6) % 7;
  const days = nightsBetween(first, addMonths(first, 1));
  const from = start ?? stay.from;
  // While the check-out is still to come, the nights up to the day looked at are shown.
  const looked = hover ?? cursor;
  const to = !start ? stay.to : looked > start && !isOff(looked) ? looked : undefined;
  const nights = nightsBetween(stay.from, stay.to);

  return (
    <div className={`flex min-w-0 flex-col gap-near ${className}`}>
      <span id={`${id}-label`} className="text-small font-medium text-subtle">
        {label}
      </span>
      <input type="hidden" name={checkInName} value={stay.from} />
      <input type="hidden" name={checkOutName} value={stay.to} />
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-describedby={`${id}-label`}
        onClick={toggle}
        className="flex min-h-control cursor-pointer flex-wrap items-center justify-between gap-x-item rounded-control border border-line-strong bg-surface px-item py-near text-left text-ink hover:border-action"
      >
        <span className="tabular-nums">
          {SHORT.format(at(stay.from))} – {SHORT.format(at(stay.to))}
        </span>
        <span className="text-small text-muted">
          {nights} {nights === 1 ? "night" : "nights"}
        </span>
      </button>
      {open ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: keys for the buttons inside
        <div
          id={id}
          onKeyDown={onKeyDown}
          className="animate-rise rounded-panel border border-line bg-surface p-item"
        >
          <div className="mx-auto max-w-80">
            <div className="flex items-center justify-between">
              <button
                type="button"
                aria-label={t("ds.previousMonth")}
                disabled={min !== undefined && first <= min}
                onClick={() => setCursor(addMonths(cursor, -1))}
                className={NAV}
              >
                <Arrow back />
              </button>
              <p aria-live="polite" className="font-display font-semibold">
                {MONTH.format(at(first))}
              </p>
              <button
                type="button"
                aria-label={t("ds.nextMonth")}
                onClick={() => setCursor(addMonths(cursor, 1))}
                className={NAV}
              >
                <Arrow />
              </button>
            </div>
            <div ref={grid} className="grid grid-cols-7 gap-y-tight text-center tabular-nums">
              {WEEKDAYS.map((day) => (
                <span key={day} aria-hidden="true" className="py-tight text-caption text-muted">
                  {day}
                </span>
              ))}
              {Array.from({ length: days }, (_, index) => {
                const date = addDays(first, index);
                const edge = date === from || date === to;
                const inside = to !== undefined && date > from && date < to;
                // One band from the check-in to the check-out, rounded at both ends.
                const band = !to
                  ? ""
                  : date === from
                    ? "rounded-l-control bg-action-tint"
                    : date === to
                      ? "rounded-r-control bg-action-tint"
                      : inside
                        ? "bg-action-tint"
                        : "";
                return (
                  <span
                    key={date}
                    style={index === 0 ? { gridColumnStart: blanks + 1 } : undefined}
                    className={band}
                  >
                    <button
                      type="button"
                      tabIndex={date === cursor ? 0 : -1}
                      disabled={isOff(date)}
                      aria-label={LONG.format(at(date))}
                      aria-pressed={edge || inside}
                      onClick={() => pick(date)}
                      onMouseEnter={() => setHover(date)}
                      className={`h-control-sm w-full cursor-pointer rounded-control disabled:pointer-events-none disabled:opacity-30 ${edge ? "bg-action font-semibold text-white" : inside ? "text-action-ink hover:bg-action/20" : "hover:bg-action/20"}`}
                    >
                      {index + 1}
                    </button>
                  </span>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-item pt-near">
              <p aria-live="polite" className="text-small text-muted">
                {start ? t("ds.nowPickTheCheckOut") : t("ds.pickADayToStart")}
              </p>
              <button
                type="button"
                onClick={close}
                className="h-control-sm shrink-0 cursor-pointer rounded-control px-item text-small font-semibold text-action-ink hover:bg-action-tint"
              >
                {t("ds.done")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
