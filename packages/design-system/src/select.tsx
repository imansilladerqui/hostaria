import {
  type ChangeEvent,
  Children,
  type CSSProperties,
  isValidElement,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

export type SelectFieldProps = {
  label: string;
  /** `<option>` elements, as in a native list. */
  children: ReactNode;
  id?: string;
  name?: string;
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
};

type Option = { value: string; text: string };

const textOf = (node: ReactNode): string =>
  Array.isArray(node)
    ? node.map(textOf).join("")
    : typeof node === "boolean"
      ? ""
      : `${node ?? ""}`;

const optionsOf = (children: ReactNode): Option[] =>
  Children.toArray(children).flatMap((child) => {
    if (!isValidElement<{ value?: string | number; children?: ReactNode }>(child)) return [];
    if (child.type !== "option") return optionsOf(child.props.children);
    const text = textOf(child.props.children);
    return [{ value: `${child.props.value ?? text}`, text }];
  });

const LIST_HEIGHT = 288;

/** Under the field, or above it when there is no room below. */
const placeBy = (field: DOMRect): CSSProperties => {
  const below = window.innerHeight - field.bottom;
  const up = below < LIST_HEIGHT && field.top > below;
  return {
    position: "fixed",
    inset: "auto",
    margin: 0,
    left: field.left,
    width: field.width,
    maxHeight: Math.min(LIST_HEIGHT, (up ? field.top : below) - 12),
    ...(up ? { bottom: window.innerHeight - field.top + 4 } : { top: field.bottom + 4 }),
  };
};

const Icon = ({ path, className }: { path: string; className: string }) => (
  <svg
    viewBox="0 0 24 24"
    width={16}
    height={16}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d={path} />
  </svg>
);

/**
 * A list to pick one from, drawn by us: the system's own looks different on each one. The value
 * lives in a hidden native `select`, so forms and `onChange` work as with any other field.
 */
export const SelectField = ({
  label,
  id,
  name,
  value,
  defaultValue,
  onChange,
  required,
  disabled,
  className = "",
  children,
}: SelectFieldProps) => {
  const generated = useId();
  const selectId = id ?? generated;
  const listId = `${selectId}-list`;
  const options = optionsOf(children);
  const [own, setOwn] = useState(defaultValue === undefined ? undefined : `${defaultValue}`);
  const current = value === undefined ? (own ?? options[0]?.value ?? "") : `${value}`;
  const selected = Math.max(
    options.findIndex((option) => option.value === current),
    0,
  );
  const [place, setPlace] = useState<CSSProperties>();
  const [active, setActive] = useState(0);
  const native = useRef<HTMLSelectElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const open = place !== undefined;

  useEffect(() => {
    if (!open) return;
    list.current?.showPopover?.();
    // The list does not follow the field: it closes when the page moves under it.
    const close = (event: Event) => {
      if (event.target !== list.current) setPlace(undefined);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView?.({ block: "nearest" });
  }, [open, active]);

  const show = (field: HTMLElement) => {
    setActive(selected);
    setPlace(placeBy(field.getBoundingClientRect()));
  };

  const choose = (index: number) => {
    setPlace(undefined);
    const select = native.current;
    const next = options[index]?.value;
    if (!select || next === undefined || next === current) return;
    // Through the native setter, so React sees a real change and calls `onChange`.
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(select, next);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };

  /** The option starting with what was just typed. */
  const find = (key: string) => {
    const now = Date.now();
    const before = now - typed.current.at < 600 ? typed.current.text : "";
    typed.current = { text: before + key.toLowerCase(), at: now };
    return options.findIndex((option) => option.text.toLowerCase().startsWith(typed.current.text));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const { key, currentTarget } = event;
    const letter = key.length === 1 && key !== " " && !event.metaKey && !event.ctrlKey;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) {
        event.preventDefault();
        show(currentTarget);
      } else if (letter) {
        const found = find(key);
        if (found >= 0) choose(found);
      }
      return;
    }
    if (key === "Tab") return setPlace(undefined);
    const last = options.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
    };
    const move = letter ? find(key) : moves[key];
    if (move !== undefined) {
      event.preventDefault();
      if (move >= 0) setActive(move);
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      choose(active);
    } else if (key === "Escape") {
      // Only the list: a modal around it stays open.
      event.preventDefault();
      event.stopPropagation();
      setPlace(undefined);
    }
  };

  return (
    <div className={`flex min-w-0 flex-col gap-near ${className}`}>
      <label htmlFor={selectId} className="text-small font-medium text-subtle">
        {label}
      </label>
      <button
        type="button"
        id={selectId}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-required={required}
        disabled={disabled}
        onClick={(event) => {
          // Safari does not focus a clicked button, and leaving it is what closes the list.
          event.currentTarget.focus();
          if (open) setPlace(undefined);
          else show(event.currentTarget);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setPlace(undefined)}
        className={`flex h-control w-full min-w-32 cursor-pointer items-center gap-near rounded-control border bg-surface pr-item pl-item text-left text-ink disabled:cursor-default disabled:opacity-60 ${open ? "border-action" : "border-line-strong"}`}
      >
        <span className="min-w-0 flex-1 truncate">{options[selected]?.text}</span>
        <Icon
          path="M6 9l6 6 6-6"
          className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <select
        ref={native}
        name={name}
        value={current}
        disabled={disabled}
        onChange={(event) => {
          setOwn(event.target.value);
          onChange?.(event);
        }}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      >
        {children}
      </select>
      {open ? (
        <div
          ref={list}
          id={listId}
          role="listbox"
          aria-label={label}
          // Above everything, a dialog too, where the browser can.
          popover={"showPopover" in HTMLElement.prototype ? "manual" : undefined}
          style={place}
          // Keeps the focus on the field while the list is used.
          onMouseDown={(event) => event.preventDefault()}
          className="z-50 animate-rise overflow-y-auto rounded-panel border border-line bg-surface p-tight text-ink shadow-lift"
        >
          {options.map((option, index) => (
            <div
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              tabIndex={-1}
              aria-selected={index === selected}
              data-value={option.value}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(index)}
              onKeyDown={() => {}}
              className={`flex cursor-pointer items-center gap-near rounded-chip px-item py-near ${index === active ? "bg-action-tint text-action-ink" : ""} ${index === selected ? "font-semibold" : ""}`}
            >
              <span className="min-w-0 flex-1 truncate">{option.text}</span>
              {index === selected ? <Icon path="M5 12l5 5 9-10" className="shrink-0" /> : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};
