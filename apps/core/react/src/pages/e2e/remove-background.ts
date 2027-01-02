/** How far a colour may be from that of the background and still count as it, and where it stops counting. */
const SAME = 24;
const DIFFERENT = 72;

/** Stands in for a real service: makes the colour of the top left corner transparent. */
export async function removeBackground({ image }: { image: Blob }): Promise<{ image: Blob }> {
  const bitmap = await createImageBitmap(image);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d")!;
  context.drawImage(bitmap, 0, 0);
  const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height);
  const { data } = pixels;
  const [red, green, blue] = data;
  for (let index = 0; index < data.length; index += 4) {
    const distance = Math.hypot(data[index] - red, data[index + 1] - green, data[index + 2] - blue);
    data[index + 3] *= Math.min(1, Math.max(0, (distance - SAME) / (DIFFERENT - SAME)));
  }
  context.putImageData(pixels, 0, 0);
  return { image: await canvas.convertToBlob({ type: "image/png" }) };
}
