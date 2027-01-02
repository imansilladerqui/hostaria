"use client";

import { type ButtonHTMLAttributes, useState } from "react";
import { useT } from "./language.js";

export type SwitchProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "onChange" | "role" | "type" | "children"
> & {
  checked: boolean;
  /** What is switched on or off, for screen readers. */
  label: string;
  onChange: (checked: boolean) => void;
};

/** On or off. It shows `checked`, so it moves only once the change has really happened. */
export const Switch = ({ checked, label, onChange, className = "", ...props }: SwitchProps) => {
  const t = useT();
  // The ring answers a change made here: not the state the screen opened with.
  const [pressed, setPressed] = useState(false);
  return (
    <button
      {...props}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => {
        setPressed(true);
        onChange(!checked);
      }}
      className={`group inline-flex min-h-control cursor-pointer items-center gap-item rounded-control px-tight font-semibold disabled:cursor-wait ${className}`}
    >
      <span
        key={String(checked)}
        aria-hidden="true"
        className={`w-7 text-left ${pressed ? "animate-pop" : ""} ${checked ? "text-action-ink" : "text-muted"}`}
      >
        {checked ? t("ds.on") : t("ds.off")}
      </span>
      <span
        aria-hidden="true"
        className={`relative h-compact w-14 rounded-full transition-colors duration-300 ${checked ? "bg-action" : "bg-line-strong"}`}
      >
        {pressed ? (
          <span
            key={String(checked)}
            className={`absolute inset-0 animate-ping-once rounded-full border-2 ${checked ? "border-action" : "border-line-strong"}`}
          />
        ) : null}
        {/* It stretches while held, then springs across. */}
        <span
          className={`absolute top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-sm transition-[left,width] duration-[420ms] ease-spring group-active:w-8 ${checked ? "left-7 group-active:left-5" : "left-1"}`}
        >
          <svg
            viewBox="0 0 24 24"
            width={14}
            height={14}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="text-action"
          >
            <path
              d="M5 13l4 4L19 7"
              strokeDasharray="24"
              strokeDashoffset="24"
              className={checked ? "animate-draw" : ""}
            />
          </svg>
        </span>
      </span>
    </button>
  );
};
