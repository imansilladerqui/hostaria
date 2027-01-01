import sharp from "sharp";
import { renderSVG } from "uqr";

/** Twice the size it is shown in, for sharp screens. */
const SIZE = 440;

/** Scanned at the desk, it opens the booking's check-in, for who is signed in at the hotel. */
const svg = (publicUrl: string, hotelId: string, bookingId: string) =>
  Buffer.from(renderSVG(`${publicUrl}/arrivals/${hotelId}/${bookingId}`));

export const qrDataUrl = (publicUrl: string, hotelId: string, bookingId: string) =>
  `data:image/svg+xml;base64,${svg(publicUrl, hotelId, bookingId).toString("base64")}`;

/** For email, where most readers show no SVG. */
export const qrPng = async (publicUrl: string, hotelId: string, bookingId: string) => {
  const png = await sharp(svg(publicUrl, hotelId, bookingId))
    .resize(SIZE, SIZE, { kernel: "nearest" })
    .png({ palette: true })
    .toBuffer();
  return png.toString("base64");
};
