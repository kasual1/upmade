jest.mock('@stencil/core', () => ({
  ...jest.requireActual('@stencil/core/internal/testing'),
  Component: () => (cls: any) => cls,
  Prop: () => () => {},
  Host: (props: any, children: any[]) => ({ type: 'Host', props, children }),
  h: (tag: any, props: any, ...children: any[]) => ({ type: tag, props, children }),
}));

import { UpmadeActiveUsers } from './upmade-active-users';

function collect(node: any, predicate: (value: any) => boolean, found: any[] = []): any[] {
  if (!node || typeof node !== 'object') {
    return found;
  }
  if (Array.isArray(node)) {
    node.forEach(child => collect(child, predicate, found));
    return found;
  }
  if (predicate(node)) {
    found.push(node);
  }
  (Array.isArray(node.children) ? node.children : [node.children]).forEach((child: any) => collect(child, predicate, found));
  return found;
}

const textOf = (node: any): string =>
  typeof node === 'string' || typeof node === 'number'
    ? String(node)
    : Array.isArray(node)
      ? node.map(textOf).join('')
      : node && typeof node === 'object'
        ? textOf(node.children ?? [])
        : '';

const wrappers = (tree: any) => collect(tree, node => node.props?.class === 'avatar-wrapper');

describe('upmade-active-users', () => {
  it('shows the users, with the ones beyond maxVisible behind an overflow count', () => {
    const component = new UpmadeActiveUsers();
    component.users = [{ id: 'ana', displayName: 'Ana' }, { id: 'bo', displayName: 'Bo' }, { id: 'cy', displayName: 'Cy' }] as any;
    component.maxVisible = 2;

    const tree = component.render();
    const entries = wrappers(tree);

    expect(entries.map(entry => textOf(entry))).toEqual(['Ana', 'Bo']);
    expect(textOf(collect(tree, node => node.props?.class === 'overflow-count'))).toBe('+1Cy');
  });

  it('hides itself without users', () => {
    const component = new UpmadeActiveUsers();
    component.users = [];

    expect(component.render().props).toEqual({ style: { display: 'none' } });
  });
});
