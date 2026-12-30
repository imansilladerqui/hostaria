import { FileClock, Hotel, Inbox, Languages, Send, SlidersHorizontal } from "lucide-react";

/**
 * Los apartados de la consola, cada uno con su dirección (/plataforma/solicitudes…). El menú
 * lateral los pinta bajo «Plataforma» y la página elige qué enseñar por la URL: así se pueden
 * enlazar, guardar y abrir en otra pestaña.
 */
export const PLATFORM_SECTIONS = [
  { key: "requests", slug: "solicitudes", icon: Inbox },
  { key: "invitations", slug: "invitaciones", icon: Send },
  { key: "hotels", slug: "hoteles", icon: Hotel },
  { key: "events", slug: "registro", icon: FileClock },
  { key: "translations", slug: "traducciones", icon: Languages },
  { key: "settings", slug: "ajustes", icon: SlidersHorizontal },
] as const;

export type PlatformTab = (typeof PLATFORM_SECTIONS)[number]["key"];

export const platformHref = (slug: string) => `/plataforma/${slug}`;

export const sectionBySlug = (slug: string) =>
  PLATFORM_SECTIONS.find((section) => section.slug === slug) ?? null;
