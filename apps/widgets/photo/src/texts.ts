const en = {
  add: 'Add a photo',
  addHint: 'Drop or paste one here, or click to choose',
  replace: 'Replace photo',
  remove: 'Remove background',
  compare: 'Compare',
  compareSlider: 'Compare before and after',
  before: 'Before',
  after: 'After',
  undo: 'Undo',
  download: 'Download as PNG',
  cancel: 'Cancel',
  adding: 'Adding the photo',
  removing: 'Removing the background',
  noImage: "This file isn't an image your browser can show.",
  missing: 'The photo could not be found.',
  failed: 'That did not work.',
};

export type TextKey = keyof typeof en;

const de: Record<TextKey, string> = {
  add: 'Foto hinzufügen',
  addHint: 'Hier ablegen, einfügen oder klicken und auswählen',
  replace: 'Foto ersetzen',
  remove: 'Hintergrund entfernen',
  compare: 'Vergleichen',
  compareSlider: 'Vorher und nachher vergleichen',
  before: 'Vorher',
  after: 'Nachher',
  undo: 'Rückgängig',
  download: 'Als PNG herunterladen',
  cancel: 'Abbrechen',
  adding: 'Foto wird hinzugefügt',
  removing: 'Hintergrund wird entfernt',
  noImage: 'Diese Datei ist kein Bild, das dein Browser anzeigen kann.',
  missing: 'Das Foto wurde nicht gefunden.',
  failed: 'Das hat nicht geklappt.',
};

export const getTexts = (locale: string): Record<TextKey, string> => (/^de\b/.test(locale) ? de : en);
