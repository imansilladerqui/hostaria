"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import Link from "next/link";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { useHotelSwitcher } from "../useMyHotels";

/**
 * Capa 3 · la tarjeta del hotel en la barra lateral. Con un solo hotel es solo un rótulo; con
 * varios, se abre una lista para cambiar sin cerrar la sesión.
 */
export const HotelSwitcher = ({
  fallbackName,
  compact = false,
}: {
  fallbackName: string;
  /** El menú está plegado: solo las iniciales del hotel, y la misma lista al pulsarlas. */
  compact?: boolean;
}) => {
  const state = useHotelSwitcher();
  const { t } = useTranslation();
  const name = state.current?.name ?? fallbackName;

  // Con un solo hotel no hay nada que pulsar: plegado, el rótulo sobra.
  if (!state.hasSeveral && compact) return null;
  if (!state.hasSeveral)
    return (
      <div className="flex flex-col gap-0.5 rounded-[10px] bg-sidebar-hover p-3">
        <span className="text-xs text-[#9aa3b5]">{t("switcher.hotel")}</span>
        <span className="font-semibold text-white">{name || "…"}</span>
      </div>
    );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: no es un control; escucha Escape y la salida del foco de los botones que contiene para cerrar la lista.
    <div
      data-tour="hotelSwitcher"
      className="relative"
      onKeyDown={(event) => event.key === "Escape" && state.close()}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && state.close()}
    >
      <button
        type="button"
        aria-expanded={state.open}
        aria-controls="hotel-switcher-list"
        disabled={state.switching}
        onClick={state.toggle}
        title={compact ? name : undefined}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] border border-sidebar-active bg-sidebar-hover p-2.5 text-left transition-colors hover:border-[#3a4560] disabled:opacity-60",
          compact && "w-10 justify-center p-1",
        )}
      >
        {state.current && (
          <span
            aria-hidden="true"
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white",
              state.current.color,
            )}
          >
            {state.current.initials}
          </span>
        )}
        <span className={cn("flex min-w-0 flex-1 flex-col leading-tight", compact && "sr-only")}>
          <span className="truncate font-semibold text-white">{name}</span>
          <span className="text-xs text-[#9aa3b5]">
            {state.switching
              ? t("switcher.switching")
              : t("switcher.change", { role: state.current?.roleLabel ?? "" })}
          </span>
        </span>
        {!(compact && state.current) && (
          <ChevronsUpDown aria-hidden="true" size={16} className="shrink-0" />
        )}
      </button>
      {state.open && (
        <div
          id="hotel-switcher-list"
          className="absolute bottom-full left-0 z-30 mb-2 flex w-64 animate-rise flex-col gap-0.5 rounded-[10px] bg-surface p-1.5 text-ink shadow-lift"
        >
          <ul aria-label={t("switcher.yourHotels")} className="flex flex-col gap-0.5">
            {state.hotels.map((hotel) => (
              <li key={hotel.id}>
                <button
                  type="button"
                  aria-current={hotel.current ? "true" : undefined}
                  onClick={() => state.pick(hotel.id, hotel.current)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-2.5 rounded-lg p-2 text-left hover:bg-ground",
                    hotel.current && "bg-action-tint hover:bg-action-tint",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-md text-[11px] font-bold text-white",
                      hotel.color,
                    )}
                  >
                    {hotel.initials}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="truncate font-semibold">{hotel.name}</span>
                    <span className="text-xs text-muted">{hotel.roleLabel}</span>
                  </span>
                  {hotel.issues.length > 0 && (
                    <span className="rounded-full bg-danger-tint px-2 py-0.5 text-[11px] font-bold text-danger">
                      <span className="sr-only">{t("switcher.pending")}</span>
                      {hotel.issues.length}
                    </span>
                  )}
                  {hotel.current && <Check aria-label={t("switcher.current")} size={16} />}
                </button>
              </li>
            ))}
          </ul>
          <Link
            href="/mis-hoteles"
            onClick={state.close}
            className="mt-1 rounded-lg border-t border-line px-2 py-2 font-semibold text-action hover:bg-ground"
          >
            {t("switcher.seeAll")}
          </Link>
        </div>
      )}
    </div>
  );
};
