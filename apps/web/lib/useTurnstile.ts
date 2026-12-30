"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Cloudflare Turnstile, la prueba anti-bots de los formularios públicos. Carga el script de
 * Cloudflare una sola vez, pinta la casilla en `ref` y devuelve el token que la API valida
 * después con su secreto. Casi siempre es invisible: solo pide un clic si duda.
 *
 * Sin NEXT_PUBLIC_TURNSTILE_SITE_KEY no hace nada (`enabled: false`): la API, sin su secreto,
 * tampoco pide la prueba. Cada token vale una sola vez: tras un envío fallido, `reset()`.
 */
type Turnstile = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      language?: string;
      appearance?: "always" | "execute" | "interaction-only";
      size?: "normal" | "flexible" | "compact";
      theme?: "light" | "dark" | "auto";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  reset: (widget: string) => void;
  remove: (widget: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading: Promise<Turnstile> | null = null;
const loadTurnstile = () => {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject());
    script.onerror = () => {
      loading = null;
      reject(new Error("No se pudo cargar Turnstile"));
    };
    document.head.append(script);
  });
  return loading;
};

export const useTurnstile = (language: string) => {
  const ref = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    if (!SITE_KEY || !ref.current) return;
    const element = ref.current;
    let alive = true;
    loadTurnstile()
      .then((turnstile) => {
        if (!alive) return;
        widget.current = turnstile.render(element, {
          sitekey: SITE_KEY,
          language,
          appearance: "interaction-only",
          size: "flexible",
          theme: "light",
          callback: setToken,
          "expired-callback": () => setToken(null),
          "error-callback": () => setToken(null),
        });
      })
      .catch(() => {
        // Sin el script (bloqueador, sin red) no hay token: la API rechazará el envío y el
        // formulario lo dice.
      });
    return () => {
      alive = false;
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, [language]);

  return {
    enabled: Boolean(SITE_KEY),
    ref,
    token,
    reset: () => {
      setToken(null);
      if (widget.current) window.turnstile?.reset(widget.current);
    },
  };
};
