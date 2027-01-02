"use client";

import type { CSSProperties, ReactNode } from "react";
import { type ExternalToast, Toaster as Sonner, toast as sonner } from "sonner";

const DURATION_MS = 4000;

/** What worked is confirmed by a tick that writes itself. */
const ICONS = {
  success: (
    <svg
      viewBox="0 0 24 24"
      width={20}
      height={20}
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path
        d="M4 12l5 5L20 6"
        strokeDasharray="24"
        strokeDashoffset="24"
        className="animate-draw"
      />
    </svg>
  ),
};

/**
 * Closes each toast on its own clock: Sonner's stops under the pointer, and the countdown bar in
 * `theme.css` does not.
 */
const timed =
  (show: (message: ReactNode, data?: ExternalToast) => string | number) =>
  (message: ReactNode, data?: ExternalToast) => {
    const duration = data?.duration ?? DURATION_MS;
    const id = show(message, {
      ...data,
      duration: Number.POSITIVE_INFINITY,
      style: { ...data?.style, "--countdown-duration": `${duration}ms` } as CSSProperties,
    });
    setTimeout(() => sonner.dismiss(id), duration);
    return id;
  };

/** `toast` for news, `toast.success` and `toast.error` for how something went. */
export const toast = Object.assign(timed(sonner), {
  success: timed(sonner.success),
  error: timed(sonner.error),
  dismiss: (id: string | number) => sonner.dismiss(id),
});

/**
 * The notices of an open modal. A modal sits above the whole page, so the root toaster would be
 * hidden behind it: this one goes on top from inside.
 */
export const ModalToaster = ({ id }: { id: string }) => (
  <div
    popover="manual"
    ref={(layer) => layer?.showPopover?.()}
    className="m-0 overflow-visible border-0 bg-transparent p-0"
  >
    <Sonner id={id} position="bottom-right" richColors icons={ICONS} />
  </div>
);

/** Put it once, at the root of the app. */
export const Toaster = () => <Sonner position="bottom-right" richColors icons={ICONS} />;
