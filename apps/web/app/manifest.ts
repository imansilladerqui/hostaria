import type { MetadataRoute } from "next";
import { BRAND } from "@/components/brand";

/**
 * Manifiesto web: permite «instalar» el panel en la tableta de recepción y que abra a pantalla
 * completa, con su icono, como una app más. Arranca en el Resumen, que es donde empieza el turno.
 */
const manifest = (): MetadataRoute.Manifest => ({
  name: "hostar.ia",
  short_name: "hostar.ia",
  description: "La IA que te ayuda con tu hotel, para hoteles independientes.",
  start_url: "/resumen",
  display: "standalone",
  background_color: BRAND.ink,
  theme_color: BRAND.ink,
  icons: [
    { src: "/icon.svg", type: "image/svg+xml", sizes: "any" },
    { src: "/apple-icon", type: "image/png", sizes: "180x180" },
  ],
});

export default manifest;
