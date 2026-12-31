const SIZE = 128;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** Crops the middle of a picture to a small square JPEG, as base64. Nothing else is uploaded. */
export const squarePhoto = async (file: File) => {
  if (file.size > MAX_FILE_BYTES) throw new Error("That picture is larger than 2 MB.");
  const picture = await createImageBitmap(file).catch(() => undefined);
  if (!picture) throw new Error("That file is not a picture.");
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot prepare the photo.");
  // JPEG has no transparency.
  context.fillStyle = "white";
  context.fillRect(0, 0, SIZE, SIZE);
  const side = Math.min(picture.width, picture.height);
  const left = (picture.width - side) / 2;
  const top = (picture.height - side) / 2;
  context.drawImage(picture, left, top, side, side, 0, 0, SIZE, SIZE);
  picture.close();
  return canvas.toDataURL("image/jpeg", 0.8).split(",")[1] ?? "";
};
