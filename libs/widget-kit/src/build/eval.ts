import { parseAst, type Plugin } from 'vite';
import { visit, type Node } from './syntax.js';

/** Fast, but also finds these words in texts. */
const CANDIDATE = /(?<![\w$.])(?:eval|Function)\(/;

/** Calls in well-known libraries that never happen in a browser of today. What comes before them stays. */
const HARMLESS = [
  // How old libraries find the global object if there is no `globalThis` or `self`.
  /(?<before>)\bFunction\((["'`])return this\2\)/g,
  // The polyfill of setImmediate, for a callback that isn't a function.
  /(?<before>\btypeof ([\w$]+)\s*!==?\s*["'`]function["'`]\s*(?:&&\s*\(|\)\s*\{?)\s*\2\s*=\s*)new Function\(["'`]{2}\s*\+\s*\2\)/g,
  // The runtime of regenerator, in strict mode without `globalThis`.
  /(?<before>)\bFunction\((["'`])r\2,\s*\2regeneratorRuntime = r\2\)/g,
];

/** Whether code runs `eval()` or `Function()`. */
function usesEval(code: string): boolean {
  const rest = HARMLESS.reduce((text, harmless) => text.replace(harmless, '$<before>0'), code);
  if (!CANDIDATE.test(rest)) {
    return false;
  }
  let isUsed = false;
  visit(parseAst(rest) as unknown as Node, ({ type, callee }) => {
    const name = type === 'CallExpression' || type === 'NewExpression' ? (callee as Node)['name'] : undefined;
    isUsed ||= name === 'eval' || name === 'Function';
  });
  return isUsed;
}

/** Notes the modules with `eval()` or `Function()` that end up in the bundle. */
export function findEvals(modules: Set<string>): Plugin {
  return {
    name: 'upmade-widget:find-evals',
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        // The whole output first, because minifying removes what never runs.
        if (output.type === 'chunk' && usesEval(output.code)) {
          for (const [id, { code }] of Object.entries(output.modules)) {
            if (code && usesEval(code)) {
              modules.add(id);
            }
          }
        }
      }
    },
  };
}
