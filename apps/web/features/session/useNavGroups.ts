import { useEffect, useState } from "react";

const STORAGE_KEY = "hostaria_nav_closed";

const readClosed = (): string[] => {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((key) => typeof key === "string") : [];
  } catch {
    return [];
  }
};

/**
 * Capa 2 · los grupos del menú lateral que se pliegan (Plataforma). Abiertos de entrada; los
 * que cierres se recuerdan en este navegador. Se lee tras montar, para que el HTML del
 * servidor y el del navegador coincidan.
 */
export const useNavGroups = () => {
  const [closed, setClosed] = useState<string[]>([]);
  useEffect(() => setClosed(readClosed()), []);
  const isOpen = (href: string) => !closed.includes(href);
  const toggle = (href: string) => {
    const next = isOpen(href) ? [...closed, href] : closed.filter((key) => key !== href);
    setClosed(next);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };
  return { isOpen, toggle };
};
