import type { MetadataRoute } from "next";
import { PUBLIC_PATHS, SITE_URL } from "@/lib/site";

/**
 * robots.txt: qué pueden recorrer los rastreadores (Google, y también los de las IAs).
 * Todo cerrado salvo lo público y llms.txt. Ojo: esto no impide indexar una URL que alguien
 * enlace; para eso el panel lleva además `noindex` en sus metadatos.
 */
const robots = (): MetadataRoute.Robots => ({
  rules: { userAgent: "*", allow: [...PUBLIC_PATHS, "/reservar/", "/llms.txt"], disallow: "/" },
  sitemap: `${SITE_URL}/sitemap.xml`,
});

export default robots;
