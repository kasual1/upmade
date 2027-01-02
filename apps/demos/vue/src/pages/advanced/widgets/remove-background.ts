/** Stands in for your server or an AI service: makes the background transparent, which has the color of the top left corner. */
export async function removeBackground(image: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(image)
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d')!
  context.drawImage(bitmap, 0, 0)

  const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height)
  const { data } = pixels
  const [red = 0, green = 0, blue = 0] = data
  for (let i = 0; i < data.length; i += 4) {
    const difference = Math.hypot(data[i]! - red, data[i + 1]! - green, data[i + 2]! - blue)
    // 0 is transparent, 255 and more is opaque. In between are the soft edges.
    data[i + 3] = (difference - 45) * 6
  }
  context.putImageData(pixels, 0, 0)
  return canvas.convertToBlob({ type: 'image/png' })
}
