# @upmade/widget-document

A document widget for the [Upmade](https://upmade.io/) infinite canvas: designed pages with text, images, shapes and label sheets, and a PDF with the same line breaks as on the screen. People edit it on the board, several at a time, and agents can fill it too.

## Use it in an app

```sh
npm install @upmade/widget-document
```

```tsx
import { documentWidget } from '@upmade/widget-document';

const widgets = [documentWidget];

<UpmadeEditor widgets={widgets} />;
```

The package has only the definition at first, about 30 kB. The widget's code, the PDF engine and the fonts are loaded when somebody needs them.

## What people can do

- Add texts, images (PNG, JPEG, WebP, GIF, SVG), rectangles and lines. Images can be picked, pasted or dropped.
- Move, resize and turn them, with guides that snap to the page, its margins and other elements.
- Use pages in A3, A4, A5, Letter, Legal or any other size. Margins are guides on the screen and aren't printed.
- Fill label sheets: choose an Avery format or describe your own, paste the addresses, and skip the labels that are already used.
- Save the document as a PDF.

The interface is in English, German, French, Spanish, Italian, Dutch, Polish and Portuguese, and follows the theme of the board.

| Keys                           | What they do                                               |
| ------------------------------ | ---------------------------------------------------------- |
| Enter on a page, Tab           | Select an element, and the next one. Shift+Tab goes back   |
| Arrow keys                     | Move by 1 mm, with Shift by 10 mm, with Alt by 0.1 mm      |
| Enter or F2                    | Edit the text                                              |
| Ctrl+A, Ctrl+D, Ctrl+B, Ctrl+I | Select all, duplicate, bold, italic                        |
| Ctrl+C, Ctrl+X, Ctrl+V         | Copy, cut, paste                                           |
| Delete                         | Delete the selection                                       |
| Escape                         | End the editing, then the selection, then leave the widget |

While you drag, Ctrl turns the guides off and Shift keeps the direction.

## Data

Positions and sizes are in millimetres from the top left corner of the page, font sizes are in points.

```ts
import type { DocumentData } from '@upmade/widget-document';

const data: DocumentData = {
  pages: {
    p1: {
      order: 1,
      width: 210,
      height: 297,
      elements: {
        title: { kind: 'text', order: 1, x: 20, y: 20, width: 170, height: 13, text: 'Summer party', fontSize: 26 },
        line: { kind: 'line', order: 2, x: 20, y: 36, width: 170, height: 0, strokeWidth: 0.5 },
      },
    },
  },
};
```

Elements are of the kind `text`, `image`, `line` or `rect`. A higher `order` lies on top. The types describe every property.

## Agents

Agents can write the data directly and call these actions. Apps can call them too.

| Action         | What it does                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| `add_page`     | Adds an empty page                                                                                     |
| `fill_labels`  | Puts one text on each label of a sheet, adds the pages for it, and returns the texts that are too long |
| `add_image`    | Adds SVG markup or an image of the document                                                            |
| `check_layout` | Measures all texts and returns what doesn't fit or can't be printed, with page and element ids         |

```ts
const labels = await upmade.addWidget(documentWidget);
if (labels) {
  const { overflowing } = await upmade.callWidget(labels, 'fill_labels', {
    preset: 'avery-l7160',
    texts: ['Anna Berg\n12 Main Street\nSpringfield', 'Ben Lowe\n3 Park Lane\nRiverside'],
  });
  const file = await upmade.exportWidget(labels, 'pdf');
}
```

`fill_labels` takes a `grid` with columns, rows and sizes, or one of these as `preset`:

| Page   | Presets                                                                                                         |
| ------ | --------------------------------------------------------------------------------------------------------------- |
| A4     | `avery-l7159`, `-l7160`, `-l7161`, `-l7162`, `-l7163`, `-l7165`, `-l7173`, `-l7651`, `-l4737`, `-3474`, `-3475` |
| Letter | `avery-5160`, `-5161`, `-5162`, `-5163`, `-5164`, `-5167`                                                       |

Print label sheets at 100 %, not "fit to page", and try one on plain paper first.

## Export

The format `pdf` contains all pages. Texts stay texts that can be searched and copied, and the fonts are embedded.

## Limits

- A text has one style. Use several texts for several styles.
- There are three fonts: Inter, Noto Serif and JetBrains Mono, each in regular, bold and italic. They cover Latin, Greek and Cyrillic.
- Other characters, such as emoji, Chinese or Arabic, show up on the screen but not in the PDF. The widget and `check_layout` say which ones.
- Images that can't be loaded are left out of the PDF. The widget and `check_layout` say where.
- Exporting and checking need a widget that the browser lays out. It may be outside the visible area, but not in an element with `display: none`.
- A document has at most 500 pages, and 8 MB of data without its images.

## License

MIT. The fonts are under the SIL Open Font License 1.1, see the `fonts` folder.
