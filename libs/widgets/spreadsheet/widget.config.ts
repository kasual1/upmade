import { defineWidget } from '@upmade/widget';
import { INSTRUCTIONS } from './src/instructions';
import { INITIAL_DATA, SPREADSHEET_DATA_VERSION, SPREADSHEET_SCHEMA } from './src/schema';
import type { SpreadsheetTypes } from './src/types';

export type { SpreadsheetData, SpreadsheetTypes } from './src/types';

const layout = { type: 'string', description: 'The layout from the last answer. The action refuses to work if rows or columns have moved since.' };
const count = { type: 'integer', minimum: 1, description: 'How many, 1 if omitted.' };
const range = (description: string) => ({ type: 'string', maxLength: 40, description });
const column = (description: string) => ({ type: 'string', pattern: '^[A-Za-z]{1,3}$', description });
const value = { type: ['string', 'number', 'boolean', 'null'] };
const color = { type: ['string', 'null'], pattern: '^#[0-9a-fA-F]{6}$', description: 'As #rrggbb.' };
const flag = { type: ['boolean', 'null'] };
const object = (properties: object, required: readonly string[] = []) => ({ type: 'object', properties, required, additionalProperties: false });

const ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23178a5b' stroke-width='1.8' stroke-linejoin='round'%3E%3Crect x='3.5' y='4.5' width='17' height='15' rx='2.5'/%3E%3Cpath d='M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10M15 9.5v10'/%3E%3C/svg%3E";

export const spreadsheetWidget = defineWidget<SpreadsheetTypes>({
  id: 'upmade.spreadsheet',
  title: {
    en: 'Spreadsheet',
    de: 'Tabelle',
    es: 'Hoja de cálculo',
    fr: 'Feuille de calcul',
    it: 'Foglio di calcolo',
    nl: 'Spreadsheet',
    pl: 'Arkusz kalkulacyjny',
    pt: 'Folha de cálculo',
  },
  description: {
    en: 'A table with formulas, number formats, and CSV and Excel export.',
    de: 'Eine Tabelle mit Formeln, Zahlenformaten und Export als CSV und für Excel.',
    es: 'Una tabla con fórmulas, formatos de número y exportación a CSV y Excel.',
    fr: 'Un tableau avec des formules, des formats de nombre et un export CSV et Excel.',
    it: 'Una tabella con formule, formati numerici ed esportazione in CSV e per Excel.',
    nl: 'Een tabel met formules, getalnotaties en export naar CSV en Excel.',
    pl: 'Tabela z formułami, formatami liczb oraz eksportem do CSV i Excela.',
    pt: 'Uma tabela com fórmulas, formatos de número e exportação para CSV e Excel.',
  },
  icon: ICON,
  size: { width: 760, height: 480, minWidth: 320, minHeight: 240 },
  entry: './src/main.ts',
  resources: {
    engine: './src/resources/engine.ts',
    'engine.wasm': '@ironcalc/wasm/wasm_bg.wasm',
    xlsx: './src/resources/xlsx.ts',
  },
  data: { version: SPREADSHEET_DATA_VERSION, schema: SPREADSHEET_SCHEMA, initial: INITIAL_DATA },
  actions: {
    get_range: {
      title: { en: 'Read cells', de: 'Zellen lesen', es: 'Leer celdas', fr: 'Lire des cellules', it: 'Leggi celle', nl: 'Cellen lezen', pl: 'Odczytaj komórki', pt: 'Ler células' },
      description:
        'Reads cells: their values row by row, the formulas behind them, and the layout for the actions that write. Reads everything up to the last filled cell if the range is omitted. At most 2,000 cells at once.',
      annotations: { readOnlyHint: true },
      inputSchema: object({ range: range('e.g. "A1:F20", "A:C" or "2:5". Whole columns and rows end at the last filled cell.') }),
      outputSchema: object(
        {
          range: { type: 'string' },
          values: {
            type: 'array',
            items: { type: 'array', items: value },
            description: 'Results of formulas included. Dates are ISO texts, errors are texts such as "#DIV/0!", empty cells are null.',
          },
          formulas: { type: 'object', additionalProperties: { type: 'string' }, description: 'The formulas by cell name.' },
          layout: { type: 'string' },
        },
        ['range', 'values', 'formulas', 'layout'],
      ),
      examples: [{}, { range: 'A1:F50' }],
    },
    set_cells: {
      title: { en: 'Write cells', de: 'Zellen schreiben', es: 'Escribir celdas', fr: 'Écrire des cellules', it: 'Scrivi celle', nl: 'Cellen schrijven', pl: 'Zapisz komórki', pt: 'Escrever células' },
      description:
        'Writes values and formulas into cells and returns the results of the formulas. Set as many cells as you like in one call, at most 5,000. Cells that are not named stay as they are, null empties a cell. Formulas that fail are listed in errors with the reason; correct them with another call.',
      inputSchema: object(
        {
          cells: {
            type: 'object',
            minProperties: 1,
            maxProperties: 5_000,
            propertyNames: { pattern: '^[A-Za-z]{1,3}[1-9][0-9]{0,4}$' },
            additionalProperties: value,
            description:
              'By cell name. Numbers as numbers, dates as "2026-03-01", formulas in English with commas, e.g. "=SUM(B2:B9)". "5%" and "12 €" also set the number format. Start with an apostrophe to keep a text as it is.',
          },
          layout,
        },
        ['cells'],
      ),
      outputSchema: object(
        {
          changed: { type: 'integer', description: 'How many cells have changed.' },
          results: { type: 'object', additionalProperties: value, description: 'What the new formulas come to, by cell name.' },
          omitted: { type: 'integer', description: 'How many more results there are. Read them with get_range.' },
          errors: { type: 'object', additionalProperties: { type: 'string' }, description: 'Formulas without a result, and why.' },
        },
        ['changed', 'results'],
      ),
      examples: [{ cells: { A1: 'Item', B1: 'Price', A2: 'Paper', B2: 4.5, A3: 'Total', B3: '=SUM(B2:B2)' } }, { cells: { C2: null }, layout: 'k3f9ab1x8c2' }],
    },
    insert_rows: {
      title: { en: 'Insert rows', de: 'Zeilen einfügen', es: 'Insertar filas', fr: 'Insérer des lignes', it: 'Inserisci righe', nl: 'Rijen invoegen', pl: 'Wstaw wiersze', pt: 'Inserir linhas' },
      description: 'Inserts empty rows. Formulas and formats follow their cells. Returns the new rows and the new layout.',
      inputSchema: object({ before: { type: 'integer', minimum: 1, description: 'The row number that the new rows go in front of.' }, count, layout }, ['before']),
      outputSchema: object({ inserted: { type: 'string', description: 'e.g. "4:6".' }, layout: { type: 'string' } }, ['inserted', 'layout']),
      examples: [{ before: 4, count: 3 }],
    },
    insert_columns: {
      title: { en: 'Insert columns', de: 'Spalten einfügen', es: 'Insertar columnas', fr: 'Insérer des colonnes', it: 'Inserisci colonne', nl: 'Kolommen invoegen', pl: 'Wstaw kolumny', pt: 'Inserir colunas' },
      description: 'Inserts empty columns. Formulas and formats follow their cells. Returns the new columns and the new layout.',
      inputSchema: object({ before: column('The letter of the column that the new ones go in front of.'), count, layout }, ['before']),
      outputSchema: object({ inserted: { type: 'string', description: 'e.g. "C:C".' }, layout: { type: 'string' } }, ['inserted', 'layout']),
      examples: [{ before: 'C' }],
    },
    delete_rows: {
      title: { en: 'Delete rows', de: 'Zeilen löschen', es: 'Eliminar filas', fr: 'Supprimer des lignes', it: 'Elimina righe', nl: 'Rijen verwijderen', pl: 'Usuń wiersze', pt: 'Eliminar linhas' },
      description: 'Deletes whole rows with everything in them. Returns the cells whose formulas lost a reference, and the new layout.',
      inputSchema: object({ from: { type: 'integer', minimum: 1, description: 'The number of the first row.' }, count, layout }, ['from']),
      outputSchema: object({ deleted: { type: 'string' }, brokenFormulas: { type: 'array', items: { type: 'string' } }, layout: { type: 'string' } }, ['deleted', 'layout']),
      examples: [{ from: 7, count: 2 }],
    },
    delete_columns: {
      title: { en: 'Delete columns', de: 'Spalten löschen', es: 'Eliminar columnas', fr: 'Supprimer des colonnes', it: 'Elimina colonne', nl: 'Kolommen verwijderen', pl: 'Usuń kolumny', pt: 'Eliminar colunas' },
      description: 'Deletes whole columns with everything in them. Returns the cells whose formulas lost a reference, and the new layout.',
      inputSchema: object({ from: column('The letter of the first column.'), count, layout }, ['from']),
      outputSchema: object({ deleted: { type: 'string' }, brokenFormulas: { type: 'array', items: { type: 'string' } }, layout: { type: 'string' } }, ['deleted', 'layout']),
      examples: [{ from: 'D' }],
    },
    format_cells: {
      title: { en: 'Format cells', de: 'Zellen formatieren', es: 'Dar formato a celdas', fr: 'Mettre en forme des cellules', it: 'Formatta celle', nl: 'Cellen opmaken', pl: 'Formatuj komórki', pt: 'Formatar células' },
      description: 'Changes how cells look. Properties that are not named stay as they are, null removes one.',
      inputSchema: object(
        {
          range: range('e.g. "A1:F1", or "B:B" for whole columns.'),
          format: {
            ...object({
              number: {
                type: ['string', 'null'],
                pattern: '^(?:(?:number|percent)(?::[0-9])?|currency:[A-Z]{3}(?::[0-9])?|date|datetime|time)$',
                description: 'How numbers look: "number:2", "percent:1", "currency:EUR", "date", "datetime" or "time". The digit is the number of decimal places.',
              },
              bold: flag,
              italic: flag,
              underline: flag,
              strike: flag,
              color: { ...color, description: 'Text color as #rrggbb.' },
              fill: { ...color, description: 'Background color as #rrggbb.' },
              align: { enum: ['left', 'center', 'right', null] },
              wrap: { ...flag, description: 'Whether long texts continue on a new line.' },
              border: { enum: ['all', 'outline', 'top', 'bottom', 'none'] },
              width: { anyOf: [{ type: 'number', minimum: 8, maximum: 2_000 }, { const: 'auto' }], description: 'The width of the columns in pixels, or "auto" to fit their content.' },
            }),
            minProperties: 1,
          },
          layout,
        },
        ['range', 'format'],
      ),
      outputSchema: object({ range: { type: 'string' } }, ['range']),
      examples: [
        { range: 'A1:F1', format: { bold: true, border: 'bottom' } },
        { range: 'B2:B20', format: { number: 'currency:EUR', width: 'auto' } },
      ],
    },
    sort_range: {
      title: { en: 'Sort rows', de: 'Zeilen sortieren', es: 'Ordenar filas', fr: 'Trier des lignes', it: 'Ordina righe', nl: 'Rijen sorteren', pl: 'Sortuj wiersze', pt: 'Ordenar linhas' },
      description: 'Sorts the rows of a range by one of its columns. Leave the header row out of the range. Returns the number of rows and the new layout.',
      inputSchema: object(
        {
          range: range('The rows to sort, without the header, e.g. "A2:F20".'),
          by: column('The letter of the column to sort by.'),
          descending: { type: 'boolean' },
          layout,
        },
        ['range', 'by'],
      ),
      outputSchema: object({ rows: { type: 'integer' }, layout: { type: 'string' } }, ['rows', 'layout']),
      examples: [{ range: 'A2:F20', by: 'C', descending: true }],
    },
  },
  exports: {
    csv: { title: 'CSV', extension: 'csv', mimeType: 'text/csv' },
    xlsx: { title: 'Excel (XLSX)', extension: 'xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  },
  agents: { data: 'none', instructions: INSTRUCTIONS },
});
