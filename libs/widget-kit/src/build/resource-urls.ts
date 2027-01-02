import path from 'node:path';
import type { Plugin } from 'vite';
import { getLocalUrl, replaceNodes, visit, type Node } from './syntax.js';

/**
 * Keeps files that are in `resources` out of the bundles: `new URL('./engine.wasm', import.meta.url)` becomes an
 * address that can't be loaded. Libraries have such a URL as the fallback for bytes that the widget passes itself.
 *
 * `resources` are the names by the real path of the file.
 */
export function resourceUrls(resources: ReadonlyMap<string, string>): Plugin {
  return {
    name: 'upmade-widget:resource-urls',
    transform(code, id) {
      if (!resources.size || !code.includes('import.meta.url')) {
        return null;
      }
      const replacements: { node: Node; text: string }[] = [];
      visit(this.parse(code) as unknown as Node, node => {
        const url = getLocalUrl(node);
        const name = url && resources.get(path.resolve(path.dirname(id), url));
        if (name) {
          replacements.push({ node, text: `new URL(${JSON.stringify(`upmade-resource:${name}`)})` });
        }
      });
      return replacements.length ? { code: replaceNodes(code, replacements), map: null } : null;
    },
  };
}
