import { HttpException, HttpStatus } from "@nestjs/common";
import sharp from "sharp";

/** Refused before decoding: a tiny file can declare an enormous picture. */
const MAX_PIXELS = 1_000_000;

/**
 * Decodes the upload and writes a new PNG from its pixels: what is kept is always a small picture,
 * never markup, and carries none of the original metadata.
 */
export const cleanLogo = async (bytes: Buffer) => {
  try {
    const picture = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "warning" });
    const { format } = await picture.metadata();
    if (format !== "png" && format !== "jpeg" && format !== "webp") throw new Error(format);
    const png = await picture
      .resize(320, 120, { fit: "inside", withoutEnlargement: true })
      .png({ palette: true })
      .toBuffer();
    return png.toString("base64");
  } catch {
    throw new HttpException(
      { code: "badImage", message: "That logo could not be used. Try another image." },
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
};
