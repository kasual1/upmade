/**
 * Loads an image from a `blob:` or `data:` address. Waits for the load event, because `decode()` may not finish
 * before the widget is visible.
 */
export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The file is not an image that the browser can show.'));
    image.src = url;
  });
}
