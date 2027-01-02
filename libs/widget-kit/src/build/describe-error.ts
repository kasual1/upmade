import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

/** What Rollup, esbuild and the plugins of Vite add to their errors. */
interface BuildError extends Error {
  id?: string;
  loc?: { file?: string; line: number; column: number };
  frame?: string;
  /** From esbuild. */
  errors?: { text: string }[];
}

/** A plugin's name, and `src/main.ts (1:8): `. */
const LABELS = /^(?:\[[^\]]+\]:? )*(?:\S+ \(\d+:\d+\): |\S+:\d+:\d+: )?/;
const UNRESOLVED_PACKAGE = /failed to resolve import "([^"]+)" from "([^"]+)"/;
/** The end of a line in a stack trace. */
const STACK_POSITION = /((?:\/|[a-zA-Z]:\\)[^()]+?):(\d+):(\d+)\)?$/;
const FRAME_LINE = /^\s*(?:\d+\s*[:|]|[|^])/;

/** A line in a file, as terminals and editors link it: `src/main.ts:2:11`. */
const toPosition = (root: string, file: string, line?: number, column = 0) =>
  [path.relative(root, file), ...(line === undefined ? [] : [line, column])].join(':');

/** The first line of the author's code in a stack trace. */
function findOrigin(stack: string, root: string): string | undefined {
  for (const line of stack.split('\n')) {
    const [, file, row, column] = STACK_POSITION.exec(line) ?? [];
    if (file?.startsWith(root + path.sep) && !file.includes('node_modules')) {
      return toPosition(root, file, Number(row), Number(column));
    }
  }
  return undefined;
}

/**
 * Where and why `source` can't be used, with the lines around the mistake: `src/main.ts:2:11: Expected "}"`. The
 * mistake can be in a file that `source` imports, or in a place that isn't known.
 */
export function describeError(error: unknown, source: string, root: string): string {
  const { errors, frame = '', id, loc, message = String(error), stack = '' } = error as Partial<BuildError>;
  const [, missing, importer] = UNRESOLVED_PACKAGE.exec(message) ?? [];
  const text = missing
    ? `Could not resolve "${missing}". Is the package installed?`
    : (errors?.[0]?.text ?? stripVTControlCharacters(message).split('\nfile: ')[0]!.replace(LABELS, ''));
  const file = loc?.file || id || importer;
  const position = file
    ? toPosition(root, file.replace(/\?.*$/, ''), loc?.line, loc && loc.column + 1)
    : (findOrigin(stack, root) ?? path.relative(root, source));
  const lines = stripVTControlCharacters(frame)
    .split('\n')
    .filter(line => FRAME_LINE.test(line));
  return [`${position}: ${text.trim()}`, ...lines].join('\n');
}
