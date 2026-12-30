import { useCallback, useEffect, useState } from "react";
import type { TourStep } from "./tourSteps";

/** Dónde se recuerda la decisión. Se inyecta para poder probarlo sin navegador. */
export type TourStorage = Pick<Storage, "getItem" | "setItem">;

const browserStorage = (kind: "local" | "session"): TourStorage | null => {
  if (typeof window === "undefined") return null;
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    // Navegación privada estricta: sin almacenamiento, el tour simplemente no se recuerda.
    return null;
  }
};

/**
 * Lógica del tour (capa 2): cuándo se abre, en qué paso va y qué se recuerda.
 *
 * - Se abre solo al entrar, mientras la persona no marque «No volver a mostrar».
 * - Como mucho una vez por sesión del navegador: no persigue a nadie en cada navegación.
 * - Se recuerda por usuario (`userId`): en un ordenador compartido de recepción cada persona decide.
 */
export const useTour = ({
  id,
  steps,
  userId,
  ready,
  storage = browserStorage("local"),
  session = browserStorage("session"),
}: {
  id: string;
  steps: TourStep[];
  userId: string | null;
  /** La pantalla ya pintó lo que el tour señala. */
  ready: boolean;
  storage?: TourStorage | null;
  session?: TourStorage | null;
}) => {
  const hiddenKey = userId ? `hostaria.tour.${id}.${userId}.hidden` : null;
  const seenKey = userId ? `hostaria.tour.${id}.${userId}.seen` : null;

  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  useEffect(() => {
    if (!ready || !hiddenKey || !seenKey) return;
    const hidden = storage?.getItem(hiddenKey) === "1";
    setDontShowAgain(hidden);
    if (hidden || session?.getItem(seenKey) === "1") return;
    session?.setItem(seenKey, "1");
    setIndex(0);
    setOpen(true);
  }, [ready, hiddenKey, seenKey, storage, session]);

  const close = useCallback(() => {
    if (hiddenKey) storage?.setItem(hiddenKey, dontShowAgain ? "1" : "0");
    setOpen(false);
  }, [hiddenKey, storage, dontShowAgain]);

  const isLast = index === steps.length - 1;

  return {
    open,
    steps,
    step: steps[index] ?? null,
    index,
    total: steps.length,
    isFirst: index === 0,
    isLast,
    dontShowAgain,
    setDontShowAgain,
    next: () => (isLast ? close() : setIndex((current) => current + 1)),
    previous: () => setIndex((current) => Math.max(0, current - 1)),
    close,
  };
};

export type TourState = ReturnType<typeof useTour>;
