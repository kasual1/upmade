/** Longest side of a stored photo in pixels. */
const MAX_SIZE = 2400;

/** Formats that are stored as they are. Others, such as SVG, become a PNG. */
const STORED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif'];

async function load(file: Blob): Promise<HTMLImageElement> {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('The browser cannot show this file as an image.'));
      image.src = url;
    });
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function draw(image: HTMLImageElement, scale: number, type: string): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The image is too large.'))), type, 0.9);
  });
}

/** Turns a file into a photo that every browser can show, and makes a huge one smaller. */
export async function prepare(file: Blob): Promise<Blob> {
  const image = await load(file);
  const scale = Math.min(1, MAX_SIZE / Math.max(image.naturalWidth, image.naturalHeight));
  if (scale === 1 && STORED_TYPES.includes(file.type)) {
    return file;
  }
  return draw(image, scale, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png');
}

export async function toPng(photo: Blob): Promise<Blob> {
  return photo.type === 'image/png' ? photo : draw(await load(photo), 1, 'image/png');
}
