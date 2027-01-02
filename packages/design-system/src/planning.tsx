import type { ReactNode } from "react";
import { useT } from "./language.js";

/*
 * The planning: a hotel seen as a building. Presentational only: what happens in a room on a day is
 * worked out by the app.
 */

const Chevron = ({ back }: { back?: boolean }) => (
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
  "inline-flex size-control-sm cursor-pointer items-center justify-center rounded-control transition-colors hover:bg-ground";

export type StripDay = {
  date: string;
  /** Short, such as "Mon 3". */
  label: string;
  /** In full, for screen readers. */
  longLabel: string;
  weekend: boolean;
  /** From 0 to 1. */
  occupancy: number;
  free: number;
};

/** Two weeks of occupancy as bars; one day is the one looked at. */
export const DayStrip = ({
  title,
  days,
  selected,
  today,
  onSelect,
  onPrevious,
  onNext,
}: {
  title: string;
  days: StripDay[];
  selected: string;
  today: string;
  onSelect: (date: string) => void;
  onPrevious: () => void;
  onNext: () => void;
}) => {
  const t = useT();
  return (
    <section
      aria-label={t("ds.pickADay")}
      className="flex flex-col gap-item rounded-panel border border-line bg-surface p-item sm:p-group"
    >
      <div className="flex flex-wrap items-center gap-near">
        <h2 className="mr-auto font-display text-heading font-semibold tracking-tight">{title}</h2>
        <button type="button" aria-label={t("ds.weekBefore")} onClick={onPrevious} className={NAV}>
          <Chevron back />
        </button>
        <button type="button" aria-label={t("ds.weekAfter")} onClick={onNext} className={NAV}>
          <Chevron />
        </button>
        <button
          type="button"
          disabled={selected === today}
          onClick={() => onSelect(today)}
          className="h-control-sm cursor-pointer rounded-control border border-line-strong px-group font-medium transition-colors hover:bg-ground disabled:pointer-events-none disabled:opacity-50"
        >
          {t("ds.today")}
        </button>
      </div>
      <div className="grid grid-cols-7 gap-near lg:grid-cols-14">
        {days.map((day) => {
          const chosen = day.date === selected;
          return (
            <button
              key={day.date}
              type="button"
              aria-pressed={chosen}
              aria-label={t("ds.roomsFree", { longLabel: day.longLabel, free: day.free })}
              onClick={() => onSelect(day.date)}
              className={`flex min-h-24 cursor-pointer flex-col items-center gap-tight rounded-field border-2 px-tight py-near transition-[background-color,translate] duration-150 hover:-translate-y-0.5 ${chosen ? "border-action bg-action-tint" : `border-transparent hover:bg-ground ${day.weekend ? "bg-weekend" : ""}`}`}
            >
              <span
                className={`text-caption font-semibold ${chosen ? "text-action-ink" : "text-subtle"} ${day.date === today ? "underline underline-offset-4" : ""}`}
              >
                {day.label}
              </span>
              <span
                aria-hidden="true"
                className="flex h-control-sm w-full items-end justify-center"
              >
                <span
                  className={`block w-3/5 rounded-t transition-[height] duration-300 ease-out-soft ${day.occupancy >= 1 ? "bg-full" : chosen ? "bg-action-ink" : "bg-bar"}`}
                  style={{ height: `${Math.max(4, Math.round(day.occupancy * 40))}px` }}
                />
              </span>
              <span
                className={`text-small ${day.free === 0 ? "font-bold text-danger" : "text-muted"}`}
              >
                {day.free}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};

const KINDS = {
  arrive: {
    tag: "ds.arrives" as const,
    tile: "border-2 border-action bg-surface",
    chip: "bg-action text-white",
  },
  swap: {
    tag: "ds.changes" as const,
    tile: "border-2 border-action bg-surface",
    chip: "bg-leave text-surface",
  },
  leave: {
    tag: "ds.leaves" as const,
    tile: "border border-leave bg-leave-tint",
    chip: "bg-leave text-surface",
  },
  stay: {
    tag: "ds.staying" as const,
    tile: "border border-bar bg-occupied",
    chip: "bg-surface text-subtle",
  },
  free: {
    tag: "ds.free" as const,
    tile: "border border-dashed border-bar bg-surface",
    chip: "bg-ground text-muted",
  },
};

export type RoomKind = keyof typeof KINDS;

/** One room on one day: who is in it and, underneath, how busy the coming days are. */
export const RoomTile = ({
  number,
  category,
  kind,
  guest,
  detail,
  urgent,
  strip,
  selected,
  dimmed,
  target,
  disabled,
  delay = 0,
  onClick,
}: {
  number: string;
  category: string;
  kind: RoomKind;
  guest?: string;
  detail?: string;
  /** The detail asks for something to be done now. */
  urgent?: boolean;
  /** Taken or not on each day from the one looked at. */
  strip: boolean[];
  selected?: boolean;
  /** Filtered out: still there, so the building keeps its shape. */
  dimmed?: boolean;
  /** A stay can be moved here. */
  target?: boolean;
  disabled?: boolean;
  /** Milliseconds before it enters: top to bottom, left to right. */
  delay?: number;
  onClick: () => void;
}) => {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={t("ds.room", {
        number,
        category,
        tag: t(target ? "ds.canMoveHere" : KINDS[kind].tag),
        value: guest ? `, ${guest}` : "",
      })}
      style={{ animationDelay: `${delay}ms` }}
      className={`flex min-h-32 min-w-0 animate-rise cursor-pointer flex-col items-start gap-tight rounded-field p-item text-left transition-[translate,box-shadow,opacity] duration-150 ease-out-soft enabled:hover:-translate-y-0.5 enabled:hover:shadow-lift disabled:cursor-default ${target ? "border-2 border-ok-ink bg-ok" : KINDS[kind].tile} ${selected ? "outline-2 outline-ink outline-offset-2" : ""} ${dimmed ? "opacity-30" : ""}`}
    >
      <span className="flex w-full items-baseline justify-between gap-tight">
        <span className="font-display text-title leading-none font-semibold">{number}</span>
        <span
          className={`truncate text-tiny font-semibold ${kind === "leave" ? "text-subtle" : "text-muted"}`}
        >
          {category}
        </span>
      </span>
      <span
        className={`rounded-chip px-near py-hair text-tiny font-bold ${target ? "bg-ok-ink text-surface" : KINDS[kind].chip}`}
      >
        {t(target ? "ds.moveHere" : KINDS[kind].tag)}
      </span>
      <span className={`w-full truncate text-small font-semibold ${guest ? "" : "text-muted"}`}>
        {guest ?? "—"}
      </span>
      <span
        className={`w-full truncate text-tiny ${urgent ? "font-bold text-danger" : kind === "leave" ? "text-subtle" : "text-muted"}`}
      >
        {detail}
      </span>
      <span aria-hidden="true" className="mt-auto flex w-full gap-px">
        {strip.map((busy, index) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: the position is the day
            key={index}
            className={`h-1.5 flex-1 rounded-[1px] ${busy ? "bg-taken" : "border border-line-strong"}`}
          />
        ))}
      </span>
    </button>
  );
};

/** A floor of the building: its number on the side, its rooms in a grid. */
export const Floor = ({
  label,
  taken,
  total,
  children,
}: {
  label: string;
  /** Left out where no day is being looked at. */
  taken?: number;
  total: number;
  children: ReactNode;
}) => {
  const t = useT();
  return (
    <section
      aria-label={t("ds.floor", { label })}
      className="grid grid-cols-[52px_minmax(0,1fr)] gap-item"
    >
      <div className="flex flex-col justify-center gap-hair border-r-2 border-floor pr-near">
        <span className="font-display text-heading leading-none font-semibold">{label}</span>
        <span className="text-tiny text-muted">{t("ds.floor2")}</span>
        <span className="text-tiny text-muted">
          {taken === undefined ? t("ds.roomCount", { count: total }) : `${taken}/${total}`}
        </span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-near">
        {children}
      </div>
    </section>
  );
};

const TONES = { default: "text-ink", action: "text-action-ink", leave: "text-leave" };

/** A few big figures side by side. */
export const Stats = ({
  label,
  items,
}: {
  label: string;
  items: { label: string; value: number | string; tone?: keyof typeof TONES }[];
}) => (
  <fieldset
    aria-label={label}
    className="min-w-0 rounded-panel border border-line bg-surface p-group"
  >
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(72px,1fr))] gap-near">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col-reverse gap-hair">
          <dt className="text-caption text-muted">{item.label}</dt>
          <dd className={`text-display font-bold ${TONES[item.tone ?? "default"]}`}>
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  </fieldset>
);

/** One room as it is, whatever the day: what it is, what it costs and what can be done with it. */
export const RoomCard = ({
  number,
  category,
  price,
  note,
  actions,
  delay = 0,
}: {
  number: string;
  category: string;
  price: string;
  note?: string;
  actions?: ReactNode;
  delay?: number;
}) => {
  const t = useT();
  return (
    <article
      aria-label={t("ds.room2", { number, category })}
      style={{ animationDelay: `${delay}ms` }}
      className="flex min-w-0 animate-rise flex-col items-start gap-tight rounded-field border border-line-strong bg-surface p-item"
    >
      <span className="font-display text-title leading-none font-semibold">{number}</span>
      <span className="w-full truncate text-tiny font-semibold text-muted">{category}</span>
      <span className="text-small font-semibold">{price}</span>
      {note ? (
        <span className="rounded-chip bg-action-tint px-near py-hair text-tiny font-bold text-action-ink">
          {note}
        </span>
      ) : null}
      {actions ? <span className="mt-auto flex gap-near pt-near">{actions}</span> : null}
    </article>
  );
};
