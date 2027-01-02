/** A node of the syntax tree that `this.parse()` of a plugin returns. */
export interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

export interface NewExpression extends Node {
  callee: Node;
  arguments: Node[];
}

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';

export function visit(node: Node, visitor: (node: Node) => void): void {
  visitor(node);
  for (const child of Object.values(node).flat()) {
    if (isNode(child)) {
      visit(child, visitor);
    }
  }
}

/** Whether a node is `new <name>(...)`. */
export const isNew = (node: unknown, name: string): node is NewExpression =>
  isNode(node) && node.type === 'NewExpression' && isNode(node['callee']) && node['callee']['name'] === name;

/** The path in `new URL('./worker.ts', import.meta.url)`. */
export function getLocalUrl(node: unknown): string | null {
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

/** Returns `code` with other code in place of some of its nodes, which are in order. */
export function replaceNodes(code: string, replacements: readonly { node: Node; text: string }[]): string {
  let result = '';
  let position = 0;
  for (const { node, text } of replacements) {
    result += code.slice(position, node.start) + text;
    position = node.end;
  }
  return result + code.slice(position);
}
