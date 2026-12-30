"use client";

import { LOCALES, type Locale } from "@/lib/i18n";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";

/**
 * Las banderas en SVG y no en emoji: Windows no pinta los emoji de bandera (enseña las letras
 * «ES»/«GB»), y así se ven igual en todos los sistemas.
 */
const Flag = ({ locale }: { locale: Locale }) =>
  locale === "es" ? (
    <svg viewBox="0 0 30 20" width="24" height="16" aria-hidden="true" className="rounded-[3px]">
      <rect width="30" height="20" fill="#c60b1e" />
      <rect y="5" width="30" height="10" fill="#ffc400" />
    </svg>
  ) : (
    <svg viewBox="0 0 60 40" width="24" height="16" aria-hidden="true" className="rounded-[3px]">
      <clipPath id="flag-gb">
        <rect width="60" height="40" />
      </clipPath>
      <g clipPath="url(#flag-gb)">
        <rect width="60" height="40" fill="#012169" />
        <path d="M0 0l60 40M60 0L0 40" stroke="#fff" strokeWidth="8" />
        <path d="M0 0l60 40M60 0L0 40" stroke="#c8102e" strokeWidth="3" />
        <path d="M30 0v40M0 20h60" stroke="#fff" strokeWidth="12" />
        <path d="M30 0v40M0 20h60" stroke="#c8102e" strokeWidth="7" />
      </g>
    </svg>
  );

const NAMES: Record<Locale, string> = { es: "Español", en: "English" };

/**
 * El selector de idioma. Dos botones con `aria-pressed`: son dos idiomas y el cambio es un
 * clic. Cada botón dice su idioma EN ese idioma (`lang`), para que quien no entiende el actual
 * encuentre el suyo, y para que el lector de pantalla lo pronuncie bien.
 * `onChange` permite a Ajustes guardar además la preferencia en el usuario.
 */
export const LanguageSwitch = ({
  onChange,
  showNames = false,
}: {
  onChange?: (locale: Locale) => void;
  showNames?: boolean;
}) => {
  const { t, locale, setLocale } = useTranslation();
  return (
    <fieldset className="flex items-center gap-1.5">
      <legend className="sr-only">{t("language.label")}</legend>
      {LOCALES.map((option) => (
        <button
          key={option}
          type="button"
          lang={option}
          aria-pressed={locale === option}
          aria-label={NAMES[option]}
          title={NAMES[option]}
          onClick={() => {
            // Primero se guarda en el usuario (si hay dónde) y luego se recarga en el idioma nuevo.
            if (onChange) onChange(option);
            else setLocale(option);
          }}
          className={cn(
            "flex min-h-10 cursor-pointer items-center gap-2 rounded-control border px-2.5 text-sm font-semibold transition-colors",
            "border-transparent opacity-60 hover:opacity-100",
            "aria-pressed:border-action aria-pressed:bg-action-tint aria-pressed:opacity-100",
          )}
        >
          <Flag locale={option} />
          {showNames && <span aria-hidden="true">{NAMES[option]}</span>}
        </button>
      ))}
    </fieldset>
  );
};
