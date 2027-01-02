import type { Plugin } from 'vite';
import { getLocalUrl, isNew, replaceNodes, visit, type NewExpression, type Node } from './syntax.js';

/**
 * Puts workers into the bundle. Vite makes files of them unless the import says `?worker&inline`, and a widget can't
 * load files.
 */
export function inlineWorkers(): Plugin {
  return {
    name: 'upmade-widget:inline-workers',
    resolveId: {
      order: 'pre',
      handler(source, importer, options) {
        return /[?&]worker(?:&|$)/.test(source) && !/[?&](?:inline|url)\b/.test(source)
          ? this.resolve(`${source}&inline`, importer, options)
          : null;
      },
    },
    async transform(code, id) {
      if (!/\bnew\s+Worker\b/.test(code) || !code.includes('import.meta.url')) {
        return null;
      }
      const workers: { node: NewExpression; url: string }[] = [];
      visit(this.parse(code) as unknown as Node, node => {
        const url = isNew(node, 'Worker') ? getLocalUrl(node.arguments[0]) : null;
        if (url !== null) {
          workers.push({ node: node as NewExpression, url });
        }
      });
      if (!workers.length) {
        return null;
      }

      const imports: string[] = [];
      const replacements: { node: Node; text: string }[] = [];
      for (const { node, url } of workers) {
        const isResolvable = url.startsWith('.') || (await this.resolve(url, id)) !== null;
        const name = `UpmadeInlineWorker${imports.length}`;
        imports.push(`import ${name} from ${JSON.stringify(`${isResolvable ? '' : './'}${url}?worker&inline`)};`);
        const options = node.arguments[1];
        replacements.push({ node, text: `new ${name}(${options ? code.slice(options.start, options.end) : ''})` });
      }
      return { code: imports.join('') + replaceNodes(code, replacements), map: null };
    },
  };
}
