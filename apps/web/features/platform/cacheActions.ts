"use server";

import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import { TRANSLATIONS_TAG } from "@/lib/messages";

const API_URL = process.env.API_URL ?? "http://localhost:4001";

/** ¿Llama alguien del equipo de la plataforma? Se le pregunta a la API con su cookie. */
const isPlatformAdmin = async () => {
  const session = (await cookies()).get("hostaria_session");
  if (!session) return false;
  const response = await fetch(`${API_URL}/api/auth/me`, {
    headers: { cookie: `hostaria_session=${session.value}` },
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  }).catch(() => null);
  if (!response?.ok) return false;
  return ((await response.json()) as { platformAdmin?: boolean }).platformAdmin === true;
};

/**
 * Tras guardar un texto en la consola, la web tira su copia de los textos y la vuelve a pedir:
 * el cambio se ve al momento en la landing y en el panel, sin desplegar.
 */
export const refreshTranslations = async () => {
  if (await isPlatformAdmin()) updateTag(TRANSLATIONS_TAG);
};
