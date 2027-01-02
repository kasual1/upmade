import type { Plugin } from 'vite';

interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';

function visit(node: Node, visitor: (node: Node) => void): void {
  visitor(node);
  for (const child of Object.values(node).flat()) {
    if (isNode(child)) {
      visit(child, visitor);
    }
  }
}

const isNew = (node: unknown, name: string): node is Node & { callee: Node; arguments: Node[] } =>
  isNode(node) && node.type === 'NewExpression' && isNode(node['callee']) && node['callee']['name'] === name;

/** The path in `new URL('./worker.ts', import.meta.url)`. */
function getLocalUrl(node: unknown): string | null {
  if (!isNew(node, 'URL')) {
    return null;
  }
  const [url, base] = node.arguments;
  const isImportMetaUrl =
    base?.type === 'MemberExpression' &&
    (base['object'] as Node).type === 'MetaProperty' &&
    (base['property'] as Node)['name'] === 'url';
  return isImportMetaUrl && url?.type === 'Literal' && typeof url['value'] === 'string' ? url['value'] : null;
}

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
      const workers: { node: Node & { arguments: Node[] }; url: string }[] = [];
      visit(this.parse(code) as unknown as Node, node => {
        const url = isNew(node, 'Worker') ? getLocalUrl(node.arguments[0]) : null;
        if (url !== null) {
          workers.push({ node: node as Node & { arguments: Node[] }, url });
        }
      });
      if (!workers.length) {
        return null;
      }

      const imports: string[] = [];
      let result = '';
      let position = 0;
      for (const { node, url } of workers) {
        const isResolvable = url.startsWith('.') || (await this.resolve(url, id)) !== null;
        const name = `UpmadeInlineWorker${imports.length}`;
        imports.push(`import ${name} from ${JSON.stringify(`${isResolvable ? '' : './'}${url}?worker&inline`)};`);
        const options = node.arguments[1];
        result += `${code.slice(position, node.start)}new ${name}(${options ? code.slice(options.start, options.end) : ''})`;
        position = node.end;
      }
      return { code: `${imports.join('')}${result}${code.slice(position)}`, map: null };
    },
  };
}
