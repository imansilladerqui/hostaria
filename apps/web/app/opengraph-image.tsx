import { ImageResponse } from "next/og";

export const alt = "hostar.ia, free hotel management software";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/* The picture a shared link shows: the building's rooms, in the brand's colors. */
const ROOMS = [
  "#3b4cca",
  "#e8eaf0",
  "#e8eaf0",
  "#ffffff",
  "#e8eaf0",
  "#c2410c",
  "#ffffff",
  "#3b4cca",
];

const Image = () =>
  new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 32,
        padding: 90,
        background: "#121826",
        color: "#ffffff",
      }}
    >
      <div style={{ display: "flex", fontSize: 110, fontWeight: 700 }}>
        hostar<span style={{ color: "#8c98f2" }}>.ia</span>
      </div>
      <div style={{ display: "flex", fontSize: 44 }}>Free hotel management software</div>
      <div style={{ display: "flex", gap: 16 }}>
        {ROOMS.map((color, index) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: the position is the room
            key={index}
            style={{ width: 110, height: 110, borderRadius: 16, background: color }}
          />
        ))}
      </div>
    </div>,
    size,
  );

export default Image;
