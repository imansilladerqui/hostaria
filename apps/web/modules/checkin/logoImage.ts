const MAX_WIDTH = 320;
const MAX_HEIGHT = 120;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** Shrinks a logo before sending it, keeping its shape and transparency. */
export const logoImage = async (file: File) => {
  if (file.size > MAX_FILE_BYTES) throw new Error("That picture is larger than 2 MB.");
  const picture = await createImageBitmap(file).catch(() => undefined);
  if (!picture) throw new Error("That file is not a picture.");
  const scale = Math.min(1, MAX_WIDTH / picture.width, MAX_HEIGHT / picture.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot prepare the logo.");
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas.toDataURL("image/webp", 0.9).split(",")[1] ?? "";
};
