"use client";

import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/useTranslation";
import { MARGIN, placeCard } from "./tourPlacement";
import type { TourState } from "./useTour";

type Rect = { top: number; left: number; width: number; height: number };
const PAD = 8;
const CARD_WIDTH = 360;

/**
 * Capa 3 del tour: oscurece la pantalla, deja un hueco sobre la zona explicada y pone
 * al lado una tarjeta con el texto. Es un diálogo modal: Esc cierra, ← y → cambian de paso.
 */
export const Tour = ({ tour }: { tour: TourState }) => {
  const [rect, setRect] = useState<Rect | null>(null);
  const { t } = useTranslation();
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardHeight, setCardHeight] = useState<number | null>(null);
  const target = tour.open ? tour.step?.target : undefined;

  // Medir la zona señalada; se vuelve a medir si la ventana cambia o se hace scroll.
  useLayoutEffect(() => {
    if (!target) {
      setRect(null);
      return;
    }
    const element = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
    if (!element) {
      setRect(null);
      return;
    }
    // Si la zona es más alta que la pantalla, que se vea su principio, no su mitad.
    const tall = element.getBoundingClientRect().height > window.innerHeight * 0.7;
    element.scrollIntoView({
      block: tall ? "start" : "center",
      inline: "nearest",
      behavior: "instant" as ScrollBehavior,
    });
    const measure = () => {
      const box = element.getBoundingClientRect();
      setRect({
        top: box.top - PAD,
        left: box.left - PAD,
        width: box.width + PAD * 2,
        height: box.height + PAD * 2,
      });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [target]);

  // El alto de la tarjeta cambia con el texto de cada paso: se mide después de pintarla.
  // biome-ignore lint/correctness/useExhaustiveDependencies: se vuelve a medir al cambiar de paso.
  useLayoutEffect(() => {
    if (cardRef.current) setCardHeight(cardRef.current.offsetHeight);
  }, [tour.index, tour.open, rect]);

  useEffect(() => {
    if (!tour.open) return;
    cardRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") tour.close();
      if (event.key === "ArrowRight") tour.next();
      if (event.key === "ArrowLeft") tour.previous();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tour.open, tour.close, tour.next, tour.previous]);

  if (!tour.open || !tour.step) return null;

  const viewport =
    typeof window === "undefined"
      ? { width: 1280, height: 800 }
      : { width: window.innerWidth, height: window.innerHeight };
  const width = Math.min(CARD_WIDTH, viewport.width - MARGIN * 2);
  // Se coloca con su alto REAL (medido tras pintarse); la primera vez, una estimación.
  const placement = placeCard(rect, { width, height: cardHeight ?? 260 }, viewport);
  const cardStyle = { width, top: placement.top, left: placement.left };

  const titleId = "tour-title";
  return (
    <div className="fixed inset-0 z-50">
      {/* El hueco iluminado: una sombra enorme alrededor oscurece todo lo demás. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed rounded-panel transition-[top,left,width,height] duration-200 motion-reduce:transition-none"
        style={
          rect
            ? {
                ...rect,
                boxShadow: "0 0 0 9999px rgba(18, 24, 38, 0.55)",
                outline: "2px solid #8c98f2",
              }
            : { inset: 0, background: "rgba(18, 24, 38, 0.55)" }
        }
      />
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby="tour-description"
        tabIndex={-1}
        className="fixed flex max-h-[calc(100vh-32px)] flex-col gap-3 overflow-y-auto rounded-panel bg-surface p-5 shadow-xl outline-none"
        style={cardStyle}
      >
        <div className="flex items-start gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-action">
              {t("tour.step", { index: tour.index + 1, total: tour.total })}
            </span>
            <h2 id={titleId} className="font-display text-lg font-semibold">
              {t(tour.step.title)}
            </h2>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="-mt-1 -mr-2 ml-auto"
            aria-label={t("tour.close")}
            onClick={tour.close}
          >
            <X aria-hidden="true" size={18} />
          </Button>
        </div>
        <p id="tour-description" className="leading-relaxed text-subtle">
          {t(tour.step.description)}
        </p>
        <div aria-hidden="true" className="flex gap-1">
          {tour.steps.map((step, index) => (
            <span
              key={step.title}
              className={`h-1 flex-1 rounded-full ${index <= tour.index ? "bg-action" : "bg-line"}`}
            />
          ))}
        </div>
        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-[13px] text-subtle">
          <input
            type="checkbox"
            className="size-4 accent-[#3B4CCA]"
            checked={tour.dontShowAgain}
            onChange={(event) => tour.setDontShowAgain(event.target.checked)}
          />
          {t("tour.dontShow")}
        </label>
        <div className="flex items-center gap-2">
          {!tour.isLast && (
            <Button variant="ghost" className="-ml-2" onClick={tour.close}>
              Saltar
            </Button>
          )}
          <span className="ml-auto" />
          {!tour.isFirst && <Button onClick={tour.previous}>{t("common.previous")}</Button>}
          <Button variant="primary" onClick={tour.next}>
            {tour.isLast ? t("tour.finish") : t("common.next")}
          </Button>
        </div>
      </div>
    </div>
  );
};
