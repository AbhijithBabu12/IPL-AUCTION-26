/** Photos are stored as 240 px squares: sharp on the auction card, about 10 KB each, and small enough for one Excel file. */
const SIZE = 240;

/** A square JPEG of the photo: the full width, from the top, because a portrait has the face there. */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error("This file is not a photo that the browser can read. Use JPG, PNG or WebP.");
  });
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d")!;
  // A JPEG has no transparency; without this a cut-out portrait gets a black background.
  context.fillStyle = "#e9e4da";
  context.fillRect(0, 0, SIZE, SIZE);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, (image.width - side) / 2, 0, side, side, 0, 0, SIZE, SIZE);
  image.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The photo could not be converted."))), "image/jpeg", 0.85),
  );
}
