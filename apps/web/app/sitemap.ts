import type { MetadataRoute } from "next";
import { PUBLIC_PATHS, SITE_URL } from "@/lib/site";

/** El mapa del sitio: solo lo público. El motor de reservas (Fase 6) sumará sus páginas aquí. */
const sitemap = (): MetadataRoute.Sitemap =>
  PUBLIC_PATHS.map((path) => ({ url: `${SITE_URL}${path}`, changeFrequency: "monthly" }));

export default sitemap;
