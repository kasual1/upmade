import { defineWidget } from '@upmade/widget';
import { FONT_FILES } from './src/fonts';
import { actionSchemas, documentSchema, initialData } from './src/schema';
import type { DocumentTypes } from './src/types';

export type { DocumentData, DocumentElement, DocumentPage, DocumentTypes } from './src/types';

const icon = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M6 2h8.5L20 7.5V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#2b6fe8"/><path d="M14.5 2 20 7.5h-4a1.5 1.5 0 0 1-1.5-1.5z" fill="#a9c6fa"/><path d="M8 12h8M8 15.5h8M8 8.5h3" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/></svg>',
)}`;

const instructions = `A document with pages for printing. All positions and sizes are in millimetres from the top left corner of the page, font sizes are in points. Each page has "elements": texts, images, lines and rects.

Elements
- "order" decides what lies on top. Use numbers with gaps, such as 1, 2, 3, and fractions to put something in between.
- text: "\\n" starts a new line. The text wraps at the box's width; it isn't cut off if the box is too low, but runs over its edge. Set "height" to about lines x fontSize x 0.46 mm (at lineHeight 1.3). A text has one style, also for "bold", "italic" and "underline". For a heading with other formatting, use a text of its own.
- line: runs from (x, y) to (x + width, y + height), so a level line has height 0.
- rect: a box with "fill" or "stroke", for backgrounds and frames. Give it a lower "order" than what lies on it.
- image: add it with the action add_image, which takes SVG markup or an image that is already in the document. Don't write an "image" reference yourself. Images on the board can't be used: ask the person to add them to the document.
- Colors are "#rrggbb". Leave out everything that has its default: 11 pt, sans, black, left, top.

Layout
- A4 is 210 x 297. Keep margins of 15 to 20 mm. Page "margins" are only guides on the screen.
- Align elements: use the same x and the same width for everything in one column, and even gaps.
- Use few sizes, such as 24 for the title, 14 for headings and 10 to 11 for the text.
- New pages: use add_page, which copies the size of the page before.

Label sheets
- Use fill_labels for addresses and other labels. Give one text per label, with "\\n" between its lines. Use a preset if the person names a product, otherwise "grid". "skip" leaves labels at the start free that are already used.
- It returns "overflowing" with the texts that are too long. Shorten them or use a smaller fontSize.
- Labels on the sheet are normal texts. Change them like any other text.

Check
- After larger changes, call check_layout. It measures the real text and returns what doesn't fit or can't be printed, with page and element ids. Fix it: make the box higher, move what is below it, shorten the text or use a smaller font size. Then check again.
- The widget exports a PDF with exactly the line breaks of the screen.

Example patch: a title and a paragraph on page p1
{"pages":{"p1":{"elements":{"title":{"kind":"text","order":1,"x":20,"y":20,"width":170,"height":13,"text":"Summer party","fontSize":26,"bold":true},"intro":{"kind":"text","order":2,"x":20,"y":38,"width":170,"height":12,"text":"Join us in the garden on 12 July from 3 pm."}}}}}`;

export const documentWidget = defineWidget<DocumentTypes>({
  id: 'upmade.document',
  title: {
    en: 'Document',
    de: 'Dokument',
    fr: 'Document',
    es: 'Documento',
    it: 'Documento',
    nl: 'Document',
    pl: 'Dokument',
    pt: 'Documento',
  },
  description: {
    en: 'Designed pages with text, images and label sheets, ready to print as a PDF.',
    de: 'Gestaltete Seiten mit Text, Bildern und Etikettenbögen, als PDF druckfertig.',
    fr: 'Des pages mises en forme avec du texte, des images et des planches d’étiquettes, prêtes à imprimer en PDF.',
    es: 'Páginas diseñadas con texto, imágenes y hojas de etiquetas, listas para imprimir en PDF.',
    it: 'Pagine con testo, immagini e fogli di etichette, pronte da stampare in PDF.',
    nl: 'Opgemaakte pagina’s met tekst, afbeeldingen en etikettenvellen, klaar om als pdf af te drukken.',
    pl: 'Zaprojektowane strony z tekstem, obrazami i arkuszami etykiet, gotowe do druku jako PDF.',
    pt: 'Páginas com texto, imagens e folhas de etiquetas, prontas para imprimir em PDF.',
  },
  icon,
  size: { width: 760, height: 820, minWidth: 320, minHeight: 320 },
  entry: './src/main.ts',
  resources: { pdf: './src/pdf/index.ts', ...FONT_FILES },
  data: { version: 1, schema: documentSchema, initial: initialData },
  actions: {
    add_page: {
      title: 'Add page',
      description:
        'Adds an empty page after the last one, or after another page, and returns its id. It has the size of the page before it unless you give a size.',
      inputSchema: actionSchemas.add_page,
      outputSchema: { type: 'object', required: ['page'], properties: { page: { type: 'string' } } },
      examples: [{}, { size: 'a5', orientation: 'landscape', name: 'Invitation' }],
    },
    fill_labels: {
      title: 'Fill label sheet',
      description:
        'Puts one text on each label of a label sheet and adds as many pages as that needs. It uses an empty last page first. Returns the page ids, the font size and "overflowing": the positions in "texts" (from 0) of those that are too long for their label.',
      inputSchema: actionSchemas.fill_labels,
      outputSchema: {
        type: 'object',
        required: ['labels', 'pages', 'fontSize', 'overflowing', 'missingCharacters'],
        properties: {
          labels: { type: 'integer' },
          pages: { type: 'array', items: { type: 'string' } },
          fontSize: { type: 'number' },
          overflowing: { type: 'array', items: { type: 'integer' } },
          missingCharacters: { type: 'string', description: 'Characters that the font lacks and the PDF leaves out' },
        },
      },
      examples: [
        {
          preset: 'avery-l7160',
          texts: ['Anna Berg\n12 Main Street\nSpringfield', 'Ben Lowe\n3 Park Lane\nRiverside'],
        },
        { grid: { columns: 3, rows: 8, gapX: 2 }, skip: 4, texts: ['Flour', 'Sugar'], align: 'center' },
      ],
    },
    add_image: {
      title: 'Add image',
      description:
        'Adds an image to a page and returns the ids of the page and the element. Takes SVG markup with a viewBox, or the "image" of an element that is already in the document.',
      inputSchema: actionSchemas.add_image,
      outputSchema: {
        type: 'object',
        required: ['page', 'element'],
        properties: { page: { type: 'string' }, element: { type: 'string' } },
      },
      examples: [
        {
          svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#2b6fe8"/></svg>',
          x: 160,
          y: 20,
          width: 30,
        },
      ],
    },
    check_layout: {
      title: 'Check layout',
      description:
        'Measures all texts with the real fonts and returns "problems": texts that are taller than their box, elements that lie outside their page, characters that can\'t be printed, and images that can\'t be loaded.',
      inputSchema: actionSchemas.check_layout,
      outputSchema: {
        type: 'object',
        required: ['problems'],
        properties: {
          problems: {
            type: 'array',
            items: {
              type: 'object',
              required: ['page', 'element', 'problem'],
              properties: {
                page: { type: 'string' },
                element: { type: 'string' },
                problem: { enum: ['text-overflow', 'outside-page', 'missing-characters', 'missing-image'] },
                characters: { type: 'string' },
              },
            },
          },
        },
      },
      annotations: { readOnlyHint: true },
      examples: [{}],
    },
  },
  exports: { pdf: { title: 'PDF', extension: 'pdf', mimeType: 'application/pdf' } },
  agents: { instructions, data: 'write' },
});
