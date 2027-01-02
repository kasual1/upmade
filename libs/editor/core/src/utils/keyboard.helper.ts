/**
 * Whether a key belongs to an input method's composition. Safari fires the Enter that confirms one after
 * `compositionend`, with `isComposing` unset but key code 229.
 */
export function isComposingKey(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}
