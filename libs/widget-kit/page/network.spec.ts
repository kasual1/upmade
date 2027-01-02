import * as Y from 'yjs';
import { Network } from './network.js';

const settle = (time = 5) => new Promise(resolve => setTimeout(resolve, time));

async function connect(network: Network, name: string): Promise<Y.Map<unknown>> {
  const document = new Y.Doc();
  await network.provider.create(name, document).connect();
  return document.getMap('data');
}

describe('Network', () => {
  it('connects the workspaces of all boards, and nothing else', async () => {
    const network = new Network();
    const first = await connect(network, 'upmade-workspace-a');
    first.set('a', 1);
    const second = await connect(network, 'upmade-workspace-b');
    const other = await connect(network, 'upmade-comments');
    expect(second.toJSON()).toEqual({ a: 1 });
    second.set('b', 2);
    await settle();
    expect(first.toJSON()).toEqual({ a: 1, b: 2 });
    expect(other.toJSON()).toEqual({});
  });

  it('delays changes and keeps their order', async () => {
    const network = new Network();
    const first = await connect(network, 'upmade-workspace-a');
    const second = await connect(network, 'upmade-workspace-b');
    network.delay = Infinity;
    first.set('a', 1);
    first.set('a', 2);
    await settle(20);
    expect(second.toJSON()).toEqual({});
    network.delay = 60;
    await settle(10);
    expect(second.toJSON()).toEqual({});
    await settle(80);
    expect(second.toJSON()).toEqual({ a: 2 });
  });

  it('forgets a board that is gone', async () => {
    const network = new Network();
    const document = new Y.Doc();
    const provider = network.provider.create('upmade-workspace-a', document);
    await provider.connect();
    const other = await connect(network, 'upmade-workspace-b');
    provider.destroy!();
    document.getMap('data').set('a', 1);
    other.set('b', 1);
    await settle();
    expect(other.toJSON()).toEqual({ b: 1 });
    expect(document.getMap('data').toJSON()).toEqual({ a: 1 });
  });
});
