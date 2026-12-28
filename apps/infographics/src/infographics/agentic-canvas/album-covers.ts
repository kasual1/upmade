import microphone from './covers/microphone.svg?raw';
import pianoKeys from './covers/piano-keys.svg?raw';
import tilted from './covers/tilted.svg?raw';
import vinyl from './covers/vinyl.svg?raw';

export interface AlbumCover {
  name: string;
  /** SVG markup. */
  svg: string;
}

/**
 * Four jazz cover versions of "Full Control" by Luca Moulin Beau. The first, "Tilted", is the cover of the music player
 * in the generative UI infographic.
 */
export const ALBUM_COVERS: AlbumCover[] = [
  { name: 'Tilted', svg: tilted },
  { name: 'Piano keys', svg: pianoKeys },
  { name: 'Vinyl', svg: vinyl },
  { name: 'Microphone', svg: microphone },
];
