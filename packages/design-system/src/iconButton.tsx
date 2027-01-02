import type { ComponentPropsWithoutRef, ElementType } from "react";

const ICONS = {
  checkIn: ["M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4", "M10 17l5-5-5-5", "M15 12H3"],
  account: ["M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21z", "M9 8h6", "M9 12h6"],
  view: ["M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z", "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
  open: ["M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z", "M13.5 6.5l4 4"],
  resend: ["M22 2 11 13", "M22 2l-7 20-4-9-9-4 20-7z"],
  cancel: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M9 9l6 6", "M15 9l-6 6"],
  remove: ["M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13", "M10 11v5", "M14 11v5"],
};

export type IconName = keyof typeof ICONS;

export type IconButtonProps<As extends ElementType = "button"> = {
  /** What it does and to what, such as "Remove Ana". It is the accessible name and the tooltip. */
  label: string;
  icon: IconName;
  tone?: "default" | "danger";
  /** A link component, when the action is going somewhere. */
  as?: As;
  className?: string;
} & Omit<ComponentPropsWithoutRef<As>, "as" | "aria-label" | "children" | "className">;

/** An action shown as an icon, for places such as the last column of a table. */
export const IconButton = <As extends ElementType = "button">({
  label,
  icon,
  tone = "default",
  as,
  className = "",
  ...props
}: IconButtonProps<As>) => {
  const Element: ElementType = as ?? "button";
  return (
    <Element
      {...(Element === "button" ? { type: "button" } : {})}
      {...props}
      aria-label={label}
      className={`group relative inline-flex size-control shrink-0 cursor-pointer items-center justify-center rounded-control border border-line-strong bg-surface transition duration-[420ms] ease-spring hover:shadow-lift active:scale-85 active:duration-100 disabled:pointer-events-none disabled:opacity-50 ${tone === "danger" ? "text-danger hover:bg-danger-tint" : "text-subtle hover:bg-ground hover:text-ink"} ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        width={20}
        height={20}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="transition-transform duration-200 ease-out-soft group-hover:scale-110"
      >
        {ICONS[icon].map((path) => (
          <path key={path} d={path} />
        ))}
      </svg>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-0 bottom-full z-10 mb-tight hidden whitespace-nowrap rounded-control bg-ink px-near py-tight text-caption font-medium text-surface group-hover:block group-hover:animate-fade group-focus-visible:block max-md:right-auto max-md:left-0"
      >
        {label}
      </span>
    </Element>
  );
};
