/**
 * La dirección pública de la web. Hace falta para las URLs absolutas que piden los buscadores
 * y las redes (Open Graph, sitemap, JSON-LD): «/login» solo no sirve fuera de la página.
 * En producción se define en el build: NEXT_PUBLIC_* se incrusta al compilar.
 */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:4000";

/** Las únicas páginas que queremos en buscadores. El panel es privado: nunca se indexa. */
export const PUBLIC_PATHS = ["/", "/en", "/login"] as const;
