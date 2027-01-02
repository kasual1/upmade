/**
 * Whether a key belongs to an input method's composition. Safari fires the Enter that confirms one after
 * `compositionend`, with `isComposing` unset but key code 229.
 */
export function isComposingKey(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** Whether the keyboard caused a click, or something else without a pointer, such as voice control. */
export function isKeyboardClick(event: MouseEvent): boolean {
  return event.detail === 0;
}
