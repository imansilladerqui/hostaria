import { ImageResponse } from "next/og";
import { BRAND, LOGO_ROOF, LOGO_SPARK } from "@/components/brand";

/**
 * La tarjeta que enseñan WhatsApp, Slack o LinkedIn al pegar un enlace. Next la genera como
 * PNG al compilar, con los mismos trazos que el logo: no hay una imagen suelta que mantener.
 */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "hostar.ia · La IA que te ayuda con tu hotel";

const OpenGraphImage = () =>
  new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 40,
        width: "100%",
        height: "100%",
        padding: 96,
        background: BRAND.ink,
        color: "white",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
        <svg viewBox="0 0 64 64" width="120" height="120" aria-hidden="true">
          <path
            d={LOGO_ROOF}
            fill="none"
            stroke="white"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d={LOGO_SPARK} fill={BRAND.ai} />
        </svg>
        <div style={{ display: "flex", fontSize: 96, fontWeight: 700 }}>
          hostar<span style={{ color: BRAND.ai }}>.ia</span>
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 44, color: "#c9cfdc", maxWidth: 900 }}>
        La IA que te ayuda con tu hotel.
      </div>
    </div>,
    size,
  );

export default OpenGraphImage;
