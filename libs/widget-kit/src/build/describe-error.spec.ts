import path from 'node:path';
import { describeError } from './describe-error.js';

const root = path.resolve('/acme');
const source = path.join(root, 'src/main.ts');
const describeIt = (error: unknown) => describeError(error, source, root);

describe('describeError', () => {
  it('names the place that the bundler found, with the lines around it', () => {
    const error = Object.assign(new Error('[vite:vue] src/App.vue (3:5): Element is missing end tag.\nfile: /acme/x'), {
      id: path.join(root, 'src/App.vue?vue&type=template'),
      loc: { line: 3, column: 4 },
      frame: 'src/App.vue\n2  |  <b>\n3  |    <i>\n   |    ^',
    });
    expect(describeIt(error)).toBe(
      'src/App.vue:3:5: Element is missing end tag.\n2  |  <b>\n3  |    <i>\n   |    ^',
    );
  });

  it('prefers the text of esbuild, which has no labels', () => {
    const error = Object.assign(new Error('Transform failed with 1 error:\nsrc/main.ts:2:10: ERROR: Unexpected ";"'), {
      errors: [{ text: 'Unexpected ";"' }],
      loc: { file: source, line: 2, column: 10 },
    });
    expect(describeIt(error)).toBe('src/main.ts:2:11: Unexpected ";"');
  });

  it('asks for a package that is missing', () => {
    const error = new Error(`[vite]: Rollup failed to resolve import "left-pad" from "${source}".\nThis is most likely…`);
    expect(describeIt(error)).toBe('src/main.ts: Could not resolve "left-pad". Is the package installed?');
  });

  it("finds the author's line in a stack trace", () => {
    const error = new Error('Boom');
    error.stack = `Error: Boom\n    at run (${path.join(root, 'node_modules/a/index.js')}:1:1)\n    at ${source}:4:7`;
    expect(describeIt(error)).toBe('src/main.ts:4:7: Boom');
  });

  it('names at least the file', () => {
    expect(describeIt('Boom')).toBe('src/main.ts: Boom');
    expect(describeIt(Object.assign(new Error('Boom'), { stack: '' }))).toBe('src/main.ts: Boom');
  });
});
