/** A file that is stored with the board. */
export interface Asset {
  $asset: string;
}

export interface Photo {
  data: {
    /** The photo's name without the file extension. */
    name?: string;
    original?: Asset;
    /** The photo without its background. */
    cutout?: Asset;
  };
  actions: { remove_background: { input: {}; output: { removed: boolean } } };
  services: { 'remove-background': { input: { image: Blob }; output: { image: Blob } } };
  exports: 'png';
}
