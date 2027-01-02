"use client";

import { type ReactNode, useEffect, useId, useLayoutEffect, useRef } from "react";
import { ModalToaster, toast } from "./toaster.js";

/**
 * A task done on top of the page. Render it while it is open. Its button, Escape and a click
 * outside all close it without doing anything.
 */
export const Modal = ({
  title,
  description,
  error,
  onClose,
  children,
}: {
  title: string;
  description?: ReactNode;
  /** Why the last attempt failed. It shows as a notice above the modal, which stays open. */
  error?: string;
  onClose: () => void;
  children: ReactNode;
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // A press that starts inside, such as selecting text, must not close it when released outside.
  const pressedOutside = useRef(false);

  // A layout effect closes it while it is still in the page, so focus returns to where it was.
  useLayoutEffect(() => {
    const dialog = ref.current;
    // The native dialog keeps focus inside and gives it back when it closes.
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  // The caller clears the error before trying again, so the same one is announced twice.
  useEffect(() => {
    if (!error) return;
    const notice = toast.error(error, { toasterId: titleId });
    return () => void toast.dismiss(notice);
  }, [error, titleId]);

  return (
    // Escape does from the keyboard what the click outside does: see onCancel.
    // biome-ignore lint/a11y/useKeyWithClickEvents: the key is handled by the native cancel event
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedOutside.current && event.target === event.currentTarget) onClose();
      }}
      className="m-auto max-h-[90dvh] w-[min(32rem,calc(100vw-2rem))] animate-pop overflow-y-auto overscroll-contain rounded-panel bg-surface p-0 text-ink shadow-xl backdrop:animate-fade backdrop:bg-sidebar/60"
    >
      <div className="flex flex-col gap-group p-section">
        <div>
          <h2 id={titleId} className="font-display text-title font-semibold text-balance">
            {title}
          </h2>
          {description ? <p className="text-muted">{description}</p> : null}
        </div>
        {children}
      </div>
      <ModalToaster id={titleId} />
    </dialog>
  );
};
