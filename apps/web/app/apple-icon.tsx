import { ImageResponse } from "next/og";
import { BRAND, LOGO_ROOF, LOGO_SPARK } from "@/components/brand";

/**
 * El icono al «añadir a la pantalla de inicio» en iPhone. Apple no acepta SVG: Next lo
 * genera como PNG de 180×180 al compilar, a partir de los mismos trazos que el logo.
 * Sin esquinas redondeadas: iOS ya las recorta.
 */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

const AppleIcon = () =>
  new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: BRAND.ink }}>
      <svg viewBox="0 0 64 64" width="180" height="180" aria-hidden="true">
        <path
          d={LOGO_ROOF}
          fill="none"
          stroke="white"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d={LOGO_SPARK} fill={BRAND.ai} />
      </svg>
    </div>,
    size,
  );

export default AppleIcon;
