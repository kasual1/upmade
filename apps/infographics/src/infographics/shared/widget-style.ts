import { darkTheme, lightTheme, type UpmadeTheme } from '@upmade/react-editor';

/*
 * The look of the widgets that the infographics generate, the same as on Upmade's website and in its docs: an ink
 * outline, soft gradients, bold brand colors and buttons like keys.
 */

/** The corners of a widget. The page draws its own frame, so the page and the editor's theme need the same. */
const CORNERS = '22px';

/** The editor's themes for such widgets: rounded like their frame, and without the default shadow around it. */
export const WIDGET_THEMES: UpmadeTheme[] = [lightTheme, darkTheme].map(theme => ({
  ...theme,
  iframe: { ...theme.iframe, borderRadius: CORNERS, boxShadow: 'none' },
  loadingPlaceholder: { ...theme.loadingPlaceholder, boxShadow: 'none' },
}));

/** The CSS each widget starts with. `main` is its frame, and `.key` a button. */
export const WIDGET_CSS = `:root { background: transparent; }
html, body { height: 100%; margin: 0; }
body { color: #0a0a0a; font: 14px/1.4 Inter, system-ui, -apple-system, "Segoe UI", sans-serif; }
main { box-sizing: border-box; height: 100%; border: 3px solid #0a0a0a; border-radius: ${CORNERS};
  background: linear-gradient(#ffffff, #fafaf8); }
.key { box-sizing: border-box; display: grid; place-items: center; flex: none; padding: 0; border: 2.5px solid #0a0a0a;
  background: linear-gradient(#ffffff, #f1f1ee 65%); box-shadow: inset 0 -3px 0 rgba(10, 10, 10, 0.08); color: inherit;
  cursor: pointer; }
`;

/** The same look in words, for the model that writes the pages of the generative UI infographic. */
export const WIDGET_DESIGN_SYSTEM = `Give every page this look, unless the user asks for another one:
  - The page draws its own frame: ":root { background: transparent; }", and one root element that fills the page \
(height: 100%, box-sizing: border-box) with border: 3px solid #0a0a0a, border-radius: ${CORNERS} and a soft background \
from white at the top to #fafaf8 or a pale tint (#ffe3f1, #d7eeff, #ccf6db, #e6dcff) at the bottom.
  - Text is #0a0a0a, secondary text #5c5c5c, in Inter, system-ui, sans-serif. Headings are 700 to 800 with slightly \
tight letter spacing.
  - Accents are #ff6ab5 (pink, the main one), #6fc3ff (blue), #4ade80 (green), #ffd60a (yellow) and #b79cff (violet), \
always with #0a0a0a text on them. One or two per page.
  - Buttons, inputs, images, charts and other colored shapes have a 2.5px solid #0a0a0a outline. Buttons have 14px \
corners, a linear-gradient(#ffffff, #f1f1ee 65%) or accent background, inset 0 -3px 0 rgba(10, 10, 10, 0.08) as shadow \
and bold labels.
  - A titled widget has a header with a 2.5px solid #0a0a0a line below it. Small facts are pills on #f4f4f5.
  - No drop shadows, and no thin gray borders.`;
