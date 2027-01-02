import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const ROOT = join(__dirname, '..');
const EXAMPLES = join(__dirname, 'readme');

/** What the shorter examples use without declaring it. */
const GLOBALS = `
import type { connect as Connect, newId as NewId, orderBetween as OrderBetween, sortByOrder as SortByOrder, UpmadeWidgetClient as Client } from '@upmade/widget/client';
import type { UpmadeWidgetTypes } from '@upmade/widget';
import type { Checklist as List } from './src/types';
import type { Rates } from './src/permissions';
declare global {
  type Checklist = List;
  type UpmadeWidgetClient<T extends UpmadeWidgetTypes> = Client<T>;
  const connect: typeof Connect;
  const newId: typeof NewId;
  const orderBetween: typeof OrderBetween;
  const sortByOrder: typeof SortByOrder;
  const widget: Client<{
    data: List['data'] & { photo?: { $asset: string } };
    services: Rates['services'];
    resources: 'pdf' | 'inter.ttf';
  }>;
}`;

it('has examples in the README without type errors', () => {
  const files = new Map([['globals.ts', GLOBALS]]);
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  for (const [, code] of readme.matchAll(/^```ts\n([\s\S]*?)^```/gm)) {
    const path = /^\/\/ (\S+\.ts)$/m.exec(code.split('\n', 1)[0])?.[1] ?? `src/example-${files.size}.ts`;
    files.set(path, `${code}\nexport {};`);
  }
  expect(files.size).toBeGreaterThan(8);

  const sources = new Map([...files].map(([path, code]) => [join(EXAMPLES, path), code]));
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
    paths: {
      '@upmade/widget': [join(ROOT, 'src/index.ts')],
      '@upmade/widget/*': [join(ROOT, 'src/*/index.ts')],
    },
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile, directoryExists } = host;
  host.directoryExists = path => path.startsWith(EXAMPLES) || directoryExists!(path);
  host.fileExists = path => sources.has(path) || fileExists(path);
  host.readFile = path => sources.get(path) ?? readFile(path);
  host.getSourceFile = (path, target, ...rest) =>
    sources.has(path)
      ? ts.createSourceFile(path, sources.get(path)!, target)
      : getSourceFile.call(host, path, target, ...rest);

  const program = ts.createProgram([...sources.keys()], options, host);
  const problems = ts.getPreEmitDiagnostics(program).map(({ file, start, messageText }) => {
    const line = file && start !== undefined ? file.text.slice(0, start).split('\n').length : 0;
    return `${file?.fileName.replace(`${EXAMPLES}/`, '')}:${line} ${ts.flattenDiagnosticMessageText(messageText, '\n')}`;
  });
  expect(problems).toEqual([]);
}, 60_000);
