"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { Button } from "./button";

/**
 * Panel lateral (`side="right"`) o diálogo centrado (`side="center"`), modal.
 *
 * No usa `<dialog>.showModal()`: el modal nativo va a la "capa superior" del navegador y
 * taparía los avisos (snackbar) con la respuesta del backend. En su lugar: portal al <body>,
 * `inert` en el resto del panel (ni foco ni clics detrás), Esc para cerrar y el foco vuelve
 * a donde estaba al cerrar.
 */
export const Overlay = ({
  open,
  onClose,
  title,
  side = "right",
  /** Centrado: «wide» para tablas (más ancho; en el móvil, la pantalla entera). */
  size = "default",
  /** Cuando el contenido ya está pintado, el foco entra al primer campo. */
  ready = true,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: "right" | "center";
  size?: "default" | "wide";
  ready?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) => {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  // onClose cambia en cada render; el efecto solo debe correr al abrir y cerrar.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = `overlay-${title.replace(/\W+/g, "-").toLowerCase()}`;

  useEffect(() => {
    if (!open) return;
    const shell = document.querySelector<HTMLElement>("[data-app-shell]");
    const previous = document.activeElement as HTMLElement | null;
    if (shell) shell.inert = true;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (shell) shell.inert = false;
      previous?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open || !ready) return;
    if (ref.current?.contains(document.activeElement)) return;
    const first = ref.current?.querySelector<HTMLElement>(
      "[data-autofocus], input:not([type=hidden]), select, textarea",
    );
    (first ?? ref.current)?.focus();
  }, [open, ready]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 z-40 flex",
        side === "right"
          ? "justify-end"
          : cn("items-center justify-center", size === "wide" ? "sm:p-4" : "p-4"),
      )}
    >
      <div aria-hidden="true" className="absolute inset-0 bg-ink/40" onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          "relative flex flex-col bg-surface text-ink shadow-xl outline-none",
          side === "right"
            ? "h-dvh w-full max-w-[520px]"
            : size === "wide"
              ? "h-dvh w-full sm:h-auto sm:max-h-[90dvh] sm:max-w-[880px] sm:rounded-panel"
              : "max-h-[90dvh] w-full max-w-[440px] rounded-panel",
        )}
      >
        <header className="flex items-center gap-3 border-b border-line px-6 py-4">
          <h2 id={titleId} className="font-display text-xl font-semibold">
            {title}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto"
            aria-label={t("common.close")}
            onClick={onClose}
          >
            <X aria-hidden="true" size={18} />
          </Button>
        </header>
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <footer
            className={cn(
              "flex flex-col gap-3 border-t border-line bg-ground px-6 py-4",
              size === "wide" && "sm:flex-row sm:justify-end",
            )}
          >
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
};
