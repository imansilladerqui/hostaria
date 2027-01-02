"use client";

import { type InputHTMLAttributes, type TextareaHTMLAttributes, useId, useState } from "react";
import { useT } from "./language.js";

export type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
};

const INPUT =
  "h-control w-full rounded-control border border-line-strong bg-surface px-item text-ink";
const LABEL = "text-small font-medium text-subtle";

/** Label, input and error, connected for screen readers. */
export const TextField = ({ label, error, id, className = "", ...props }: TextFieldProps) => {
  const generated = useId();
  const inputId = id ?? generated;
  return (
    <div className={`flex flex-col gap-near ${className}`}>
      <label htmlFor={inputId} className={LABEL}>
        {label}
      </label>
      <input
        {...props}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-error` : undefined}
        className={INPUT}
      />
      {error ? (
        <span id={`${inputId}-error`} className="text-small text-danger">
          {error}
        </span>
      ) : null}
    </div>
  );
};

/** A longer text, of several lines. */
export const TextArea = ({
  label,
  id,
  className = "",
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) => {
  const generated = useId();
  const inputId = id ?? generated;
  return (
    <div className={`flex flex-col gap-near ${className}`}>
      <label htmlFor={inputId} className={LABEL}>
        {label}
      </label>
      <textarea
        {...props}
        id={inputId}
        className="w-full rounded-field border border-line-strong bg-surface px-group py-item text-ink"
      />
    </div>
  );
};

/** An eye, struck through while the password is in view. */
const Eye = ({ off }: { off: boolean }) => (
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
  >
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    {off ? <path d="M4 4l16 16" /> : null}
  </svg>
);

/** A password field with a show/hide toggle. */
export const PasswordField = ({
  label,
  id,
  className = "",
  ...props
}: Omit<TextFieldProps, "type" | "error">) => {
  const t = useT();
  const generated = useId();
  const inputId = id ?? generated;
  const [visible, setVisible] = useState(false);
  return (
    <div className={`flex flex-col gap-near ${className}`}>
      <label htmlFor={inputId} className={LABEL}>
        {label}
      </label>
      <span className="relative">
        <input
          {...props}
          id={inputId}
          type={visible ? "text" : "password"}
          className={`${INPUT} pr-band`}
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-pressed={visible}
          aria-label={t("ds.showPassword")}
          className="absolute inset-y-0 right-0 flex cursor-pointer items-center rounded-control px-item text-action-ink"
        >
          <Eye off={visible} />
        </button>
      </span>
    </div>
  );
};

const CopyIcon = ({ done }: { done: boolean }) => (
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
  >
    {done ? (
      <path d="M5 13l4 4L19 7" />
    ) : (
      <>
        <rect x="9" y="9" width="11" height="11" rx="2" />
        <path d="M5 15V6a2 2 0 0 1 2-2h9" />
      </>
    )}
  </svg>
);

/** A value to take elsewhere, such as a link: read-only, with a button that copies it. */
export const CopyField = ({
  label,
  value,
  onCopy,
}: {
  label: string;
  value: string;
  onCopy?: () => void;
}) => {
  const t = useT();
  const inputId = useId();
  const [copied, setCopied] = useState<string>();

  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(value);
    onCopy?.();
  };

  return (
    <div className="flex min-w-0 flex-col gap-near">
      <label htmlFor={inputId} className={LABEL}>
        {label}
      </label>
      <span className="relative">
        <input
          id={inputId}
          readOnly
          value={value}
          translate="no"
          onFocus={(event) => event.target.select()}
          className={`${INPUT} truncate pr-band`}
        />
        <button
          type="button"
          onClick={copy}
          aria-label={t("ds.copy", { value: label.toLowerCase() })}
          className="absolute inset-y-0 right-0 flex cursor-pointer items-center rounded-control px-item text-action-ink"
        >
          <CopyIcon done={copied === value} />
        </button>
      </span>
    </div>
  );
};
