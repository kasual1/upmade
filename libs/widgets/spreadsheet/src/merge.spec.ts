import { parseRange } from './address';
import { getFormat } from './formats';
import { getLayout } from './layout';
import { deleteLines, formatRange, insertLines, moveLines, setCells, setRange, sortRange } from './sheet';
import { createRandom, createSheet, Peer, show } from './test-utils';
import type { SpreadsheetData, SpreadsheetPatch } from './types';

/*
 * Two people change the same sheet at the same time. The data is merged as on a board: one flat Yjs map, where only
 * changes to the same value overwrite each other.
 */

const range = (text: string) => parseRange(text, 10_000, 256);
const base = () =>
  createSheet({
    A1: 'Name', B1: 'Amount', C1: 'Double',
    A2: 'c', B2: 3, C2: '=B2*2',
    A3: 'a', B3: 1, C3: '=B3*2',
    A4: 'b', B4: 2, C4: '=B4*2',
    A5: 'Total', B5: '=SUM(B2:B4)',
  });

type Step = (data: SpreadsheetData) => SpreadsheetPatch;

/** Applies both changes to copies that don't know of each other, merges them and returns what both see afterwards. */
function together(a: Step, b: Step, data = base()): { data: SpreadsheetData; peers: [Peer, Peer] } {
  const results = [
    [a, b],
    [b, a],
  ].map(steps => {
    const peers = Peer.createPair(data);
    peers.forEach((peer, i) => peer.update(steps[i](peer.data)));
    Peer.sync(...peers);
    expect(peers[0].data).toEqual(peers[1].data);
    return { data: peers[0].data, peers };
  });
  // Who was first only matters when both change the same value.
  expect(show(results[0].data)).toEqual(show(results[1].data));
  return results[0];
}

const insertRow = (at: number): Step => data => insertLines(data, 'rows', at, 1, createRandom(3));
const deleteRow = (at: number): Step => data => deleteLines(data, 'rows', at, 1);
const set = (cells: Parameters<typeof setCells>[1]): Step => data => setCells(data, cells);
const sort: Step = data => {
  const cells = show(data);
  return sortRange(data, range('A2:C4'), 1, false, (row, col) => cells[String.fromCharCode(65 + col) + (row + 1)] ?? null);
};

describe('a row is inserted', () => {
  it('while someone edits a cell below', () => {
    expect(show(together(insertRow(2), set({ B4: 20, C5: '=B5*2' })).data)).toEqual({
      A1: 'Name', B1: 'Amount', C1: 'Double',
      A2: 'c', B2: 3, C2: '=B2*2',
      A4: 'a', B4: 1, C4: '=B4*2',
      A5: 'b', B5: 20, C5: '=B5*2',
      A6: 'Total', B6: '=SUM(B2:B5)', C6: '=B6*2',
    });
  });

  it('by both in the same place', () => {
    const rows = (name: string, seed: number): Step => data => {
      const inserted = insertLines(data, 'rows', 2, 3, createRandom(seed));
      const ids = Object.keys(inserted.rows!);
      return { ...inserted, cells: Object.fromEntries(ids.map((id, i) => [`${id}:1`, name + i])) };
    };
    const { data } = together(rows('x', 1), rows('y', 2));
    const column = Object.entries(show(data)).filter(([name]) => name.startsWith('A')).map(([, value]) => value);
    // One block after the other, not alternating.
    expect(column).toHaveLength(11);
    expect(['x0,x1,x2,y0,y1,y2', 'y0,y1,y2,x0,x1,x2']).toContain(column.slice(2, 8).join());
    expect(show(data).B11).toBe('=SUM(B2:B10)');
  });

  it('while someone pastes a table across that place', () => {
    const { data } = together(insertRow(3), data => setRange(data, 2, 4, [[1], [2], [3]]));
    expect(show(data)).toMatchObject({ E3: 1, E5: 2, E6: 3 });
  });
});

it('rows are spread out to make room while someone edits and deletes them', () => {
  const crowded = base();
  const data = { ...crowded, rows: { 3: 2 + 1e-12, 4: 2 + 2e-12 } };
  const insert = insertRow(2);
  expect(Object.keys(insert(data).rows!).length).toBeGreaterThan(3);
  const change: Step = current => ({ ...deleteLines(current, 'rows', 2, 1), cells: { ...deleteLines(current, 'rows', 2, 1).cells, '4:2': 20 } });
  expect(show(together(insert, change, data).data)).toMatchObject({ A2: 'c', A4: 'b', B4: 20, C4: '=B4*2', A5: 'Total', B5: '=SUM(B2:B4)' });
});

describe('rows are sorted', () => {
  it('while someone edits one of them', () => {
    expect(show(together(sort, set({ A2: 'see', B3: '=B2+1' })).data)).toEqual({
      A1: 'Name', B1: 'Amount', C1: 'Double',
      A2: 'a', B2: '=B4+1', C2: '=B2*2',
      A3: 'b', B3: 2, C3: '=B3*2',
      A4: 'see', B4: 3, C4: '=B4*2',
      A5: 'Total', B5: '=SUM(B2:B4)',
    });
  });

  it('while someone inserts a row between them', () => {
    const cells = show(together(sort, insertRow(3)).data);
    expect(cells).toMatchObject({ A2: 'a', A6: 'Total', B6: '=SUM(B2:B5)' });
    expect(['A3', 'A4', 'A5'].map(name => cells[name]).filter(Boolean)).toEqual(['b', 'c']);
  });

  it('while someone deletes one of them', () => {
    expect(show(together(sort, deleteRow(2)).data)).toMatchObject({ A2: 'b', A3: 'c', A4: 'Total', B4: '=SUM(B2:B3)' });
  });
});

describe('a row is deleted', () => {
  it('while someone edits it: it stays deleted, and nothing of it shows', () => {
    const { data } = together(deleteRow(3), set({ B4: 20, D4: 'new' }));
    expect(show(data)).toEqual({
      A1: 'Name', B1: 'Amount', C1: 'Double',
      A2: 'c', B2: 3, C2: '=B2*2',
      A3: 'a', B3: 1, C3: '=B3*2',
      A4: 'Total', B4: '=SUM(B2:B3)',
    });
  });

  it('while someone edits it, and comes back with the edit when that is undone', () => {
    const { peers } = together(deleteRow(3), set({ B4: 20 }));
    peers[0].undo();
    Peer.sync(...peers);
    expect(show(peers[1].data)).toMatchObject({ A4: 'b', B4: 20, C4: '=B4*2', B5: '=SUM(B2:B4)' });
  });

  it('while someone writes a formula about it', () => {
    expect(show(together(deleteRow(3), set({ D1: '=SUM(B2:B4)', D2: '=B4' })).data)).toMatchObject({ D1: '=SUM(B2:B3)', D2: '=#REF!' });
  });

  it('by both', () => {
    expect(show(together(deleteRow(3), deleteRow(3)).data)).toMatchObject({ A3: 'a', A4: 'Total', B4: '=SUM(B2:B3)' });
  });
});

describe('a cell', () => {
  it('can be typed into and formatted at the same time, in every property on its own', () => {
    const { data } = together(
      data => formatRange(data, range('D9'), { bold: true, number: 'currency:EUR' }),
      data => ({ ...setCells(data, { D9: 5 }), ...formatRange(data, range('D9'), { fill: '#ffff00' }) }),
    );
    expect(show(data).D9).toBe(5);
    expect(getFormat(data, getLayout(data), 8, 3)).toEqual({ bold: true, number: 'currency:EUR', fill: '#ffff00' });
  });

  it('keeps the edit of one person when the other undoes theirs', () => {
    const peers = Peer.createPair(base());
    peers[0].update(formatRange(peers[0].data, range('A1'), { bold: true }));
    Peer.sync(...peers);
    peers[1].update(formatRange(peers[1].data, range('B1'), { bold: true }));
    Peer.sync(...peers);
    peers[0].undo();
    Peer.sync(...peers);
    expect(peers[1].data.formats.bold).toEqual({ '1:2': true });
  });
});

it('a row is moved while someone edits it', () => {
  const move: Step = data => moveLines(data, 'rows', 3, 1, 1, createRandom(3));
  expect(show(together(move, set({ B4: 20 })).data)).toMatchObject({ A2: 'b', B2: 20, C2: '=B2*2', A3: 'c', A4: 'a', B5: '=SUM(B2:B4)' });
});

it('random changes never leave two copies different', () => {
  const random = createRandom(11);
  const pick = (count: number) => Math.floor(random() * count);
  for (let run = 0; run < 15; run++) {
    const peers = Peer.createPair(base());
    for (let round = 0; round < 6; round++) {
      for (const peer of peers) {
        for (let step = pick(3); step >= 0; step--) {
          const { data } = peer;
          const row = pick(6);
          const steps: (() => SpreadsheetPatch | void)[] = [
            () => setCells(data, { [`${'ABCD'[pick(4)]}${row + 1}`]: [5, 'x', null, `=SUM(B${row + 1}:B${row + 3})+A1`][pick(4)] }),
            () => insertLines(data, 'rows', row, 1 + pick(2), random),
            () => deleteLines(data, 'rows', row, 1),
            () => moveLines(data, 'rows', row, 1, pick(8), random),
            () => insertLines(data, 'cols', pick(3), 1, random),
            () => sortRange(data, { top: 1, left: 0, bottom: 4, right: 255 }, 1, false, r => show(data)[`B${r + 1}`] ?? null, { random }),
            () => peer.undo(),
          ];
          const patch = steps[pick(steps.length)]();
          if (patch) peer.update(patch);
        }
      }
      Peer.sync(...peers);
      expect(show(peers[0].data)).toEqual(show(peers[1].data));
      // Everyone still sees every row exactly once.
      const { rows } = getLayout(peers[0].data);
      expect(new Set(rows.ids).size).toBe(rows.length);
    }
  }
});
