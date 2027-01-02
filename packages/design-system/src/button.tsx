"use client";

import { type ButtonHTMLAttributes, useId } from "react";

const VARIANTS = {
  primary: "bg-action font-semibold text-white hover:bg-action-hover",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-ground",
  danger: "border border-line-strong bg-surface text-danger hover:bg-danger-tint",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANTS;
  /**
   * The screen is waiting for the server: every button that got it is disabled, and the one that was
   * pressed shows that it is the one waiting. Whether it worked is told afterwards, by a notice.
   */
  busy?: boolean;
};

/** Which button was pressed last: one `busy` of a screen is usually shared by several. */
let pressed = "";

/** Always as wide as its text, also inside a column that would stretch it. */
export const Button = ({
  variant = "secondary",
  type = "button",
  className = "",
  busy = false,
  disabled,
  onClick,
  children,
  ...props
}: ButtonProps) => {
  const id = useId();
  const waiting = busy && pressed === id;
  return (
    <button
      type={type}
      className={`inline-flex h-control w-fit cursor-pointer items-center justify-center gap-near whitespace-nowrap rounded-control px-group font-medium transition duration-[420ms] ease-spring hover:shadow-lift active:scale-90 active:shadow-none active:duration-100 disabled:pointer-events-none ${waiting ? "" : "disabled:opacity-50"} ${VARIANTS[variant]} ${className}`}
      disabled={disabled || busy}
      aria-busy={waiting || undefined}
      // Enter in a form clicks its button, so this covers the keyboard too.
      onClick={(event) => {
        pressed = id;
        onClick?.(event);
      }}
      {...props}
    >
      {waiting ? (
        <span
          aria-hidden="true"
          className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-pulse"
        />
      ) : null}
      {children}
    </button>
  );
};
