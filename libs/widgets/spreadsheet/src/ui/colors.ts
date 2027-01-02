/** The colours to choose from: six tones each, from grey to the spectrum, strong and pale. */
export const PALETTE: readonly string[] = [
  ['#18181b', '#52525b', '#a1a1aa', '#d4d4d8', '#f4f4f5', '#ffffff'],
  ['#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0284c7', '#7c3aed'],
  ['#fecaca', '#fed7aa', '#fef08a', '#bbf7d0', '#bae6fd', '#ddd6fe'],
].flat();

const MIN_CONTRAST = 2;

/** Black or white, whichever is easier to read on a colour. */
export function getTextColor(background: string): string {
  return luminance(background) > 0.3 ? '#18181b' : '#ffffff';
}

/** Whether a text in `color` can be read on `background`. Somebody may have chosen it for the other theme. */
export function isReadable(color: string, background: string): boolean {
  const [a, b] = [luminance(color), luminance(background)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= MIN_CONTRAST;
}

function luminance(color: string): number {
  const [red, green, blue] = [1, 3, 5].map(start => {
    const value = parseInt(color.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
