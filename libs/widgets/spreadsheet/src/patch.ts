import { SpreadsheetError } from './errors';
import { MAX_CELLS, MAX_TEXT_LENGTH } from './limits';
import type { SpreadsheetData, SpreadsheetFormat, SpreadsheetPatch, SpreadsheetValue } from './types';

type FormatProperty = keyof SpreadsheetFormat;

/** Collects changes to a sheet. Leaves out everything that is already so. */
export class PatchBuilder {
  private readonly data: SpreadsheetData;
  private readonly patch: SpreadsheetPatch = {};

  constructor(data: SpreadsheetData) {
    this.data = data;
  }

  /** The value as it will be, or `undefined` for an empty cell. */
  public getCell(key: string): SpreadsheetValue | undefined {
    return read(this.patch.cells, this.data.cells, key);
  }

  public setCell(key: string, value: SpreadsheetValue | undefined): void {
    if (typeof value === 'string' && value.length > MAX_TEXT_LENGTH) {
      throw new SpreadsheetError('limit', `A cell can hold at most ${MAX_TEXT_LENGTH} characters, this one would have ${value.length}.`);
    }
    write((this.patch.cells ??= {}), this.data.cells, key, value);
  }

  public getFormat<P extends FormatProperty>(property: P, key: string): SpreadsheetFormat[P] | undefined {
    return read(this.patch.formats?.[property], this.data.formats[property], key) as SpreadsheetFormat[P] | undefined;
  }

  public setFormat<P extends FormatProperty>(property: P, key: string, value: SpreadsheetFormat[P] | undefined): void {
    const formats: { [name: string]: { [key: string]: unknown } } = (this.patch.formats ??= {});
    write((formats[property] ??= {}), this.data.formats[property], key, value);
  }

  public setOrder(axis: 'rows' | 'cols', id: string, order: number): void {
    write((this.patch[axis] ??= {}), this.data[axis], id, order);
  }

  public deleteLine(axis: 'rows' | 'cols', id: string): void {
    const name = axis === 'rows' ? 'deletedRows' : 'deletedCols';
    write((this.patch[name] ??= {}), this.data[name], id, true);
  }

  public setSize(axis: 'rows' | 'cols', id: string, size: number | undefined): void {
    const name = axis === 'rows' ? 'heights' : 'widths';
    write((this.patch[name] ??= {}), this.data[name], id, size);
  }

  /** The patch without empty parts. Throws if the sheet would have too many cells. */
  public build(): SpreadsheetPatch {
    const { formats, ...rest } = this.patch;
    const result: SpreadsheetPatch = withoutEmpty(rest);
    const changedFormats = formats && withoutEmpty(formats);
    if (changedFormats && Object.keys(changedFormats).length > 0) result.formats = changedFormats;
    this.checkCellCount(result);
    return result;
  }

  private checkCellCount({ cells = {} }: SpreadsheetPatch): void {
    let added = 0;
    for (const key of Object.keys(cells)) {
      if (cells[key] === null) added--;
      else if (this.data.cells[key] === undefined) added++;
    }
    if (added <= 0) return;
    const count = Object.keys(this.data.cells).length + added;
    if (count > MAX_CELLS) throw new SpreadsheetError('limit', `A sheet can hold at most ${MAX_CELLS} filled cells, this would make ${count}.`);
  }
}

/**
 * Cuts a large patch into several of at most about `maxLength` characters. Write them with the same `group`, so that
 * they remain one undo step.
 */
export function splitPatch(patch: SpreadsheetPatch, maxLength: number): SpreadsheetPatch[] {
  const parts: SpreadsheetPatch[] = [];
  let length = Infinity;
  const add = (path: readonly string[], key: string, value: unknown): void => {
    const size = JSON.stringify(key).length + JSON.stringify(value).length + 2;
    if (length + size > maxLength) {
      parts.push({});
      length = 0;
    }
    length += size;
    let target = parts[parts.length - 1] as { [name: string]: unknown };
    for (const name of path) target = (target[name] ??= {}) as { [name: string]: unknown };
    target[key] = value;
  };
  for (const [name, map] of Object.entries(patch)) {
    for (const [key, value] of Object.entries(map)) {
      if (name === 'formats') for (const [cell, format] of Object.entries(value as object)) add([name, key], cell, format);
      else add([name], key, value);
    }
  }
  return parts;
}

type Map<V> = { readonly [key: string]: V } | undefined;

function read<V>(changes: Map<V | null>, current: Map<V>, key: string): V | undefined {
  const changed = changes?.[key];
  return changed === undefined ? current?.[key] : (changed ?? undefined);
}

function write(changes: { [key: string]: unknown }, current: Map<unknown>, key: string, value: unknown): void {
  if (current?.[key] === value) delete changes[key];
  else changes[key] = value ?? null;
}

function withoutEmpty<T extends object>(parts: T): T {
  return Object.fromEntries(Object.entries(parts).filter(([, part]) => Object.keys(part as object).length > 0)) as T;
}
