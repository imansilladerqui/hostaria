"use client";

import Link from "next/link";
import { LOCALE_COOKIE } from "@/lib/i18n";
import type { LandingLocale } from "../landingTypes";

/**
 * ES / EN de la landing. Cada idioma es su propia URL (/ y /en, para los buscadores), y al
 * elegir uno se guarda en la misma cookie que el idioma del panel: quien eligió inglés vuelve a
 * la portada en inglés y entra al panel en inglés.
 */
export const LandingLanguage = ({ locale, label }: { locale: LandingLocale; label: string }) => (
  <nav className="lang" aria-label={label}>
    {(["es", "en"] as const).map((code) => (
      <Link
        key={code}
        href={code === "es" ? "/" : "/en"}
        hrefLang={code}
        aria-current={code === locale ? "true" : undefined}
        className={code === locale ? "on" : undefined}
        onClick={() => {
          // biome-ignore lint/suspicious/noDocumentCookie: una cookie simple de preferencia, sin datos sensibles.
          document.cookie = `${LOCALE_COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`;
        }}
      >
        {code.toUpperCase()}
      </Link>
    ))}
  </nav>
);
