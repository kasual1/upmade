import { getLayout } from '../layout';
import { INITIAL_DATA } from '../schema';
import { deleteLines, insertLines } from '../sheet';
import { applyPatch } from '../test-utils';
import type { SpreadsheetPatch } from '../types';
import { EditSession } from './edit-session';

const layout = getLayout(INITIAL_DATA);
const cell = (row: number, col: number) => ({ top: row, left: col, bottom: row, right: col });

function type(text: string, caret = text.length): EditSession {
  const session = new EditSession('1:1', '', 'typing', '');
  session.input(text, [caret, caret]);
  return session;
}

describe('EditSession', () => {
  it.each([
    ['=', true],
    ['=A1+', true],
    ['=SUM(A1, ', true],
    ['=SUM(A1', false],
    ['="a+', false],
    ['1+', false],
  ])('takes a clicked cell after %s: %s', (text, canPick) => {
    expect(type(text).canPick).toBe(canPick);
  });

  it('replaces the picked cell until something is typed', () => {
    const session = type('=SUM()', 5);
    session.pick(cell(0, 0), 'cell');
    session.pick({ top: 0, left: 0, bottom: 2, right: 1 }, 'range');
    expect([session.text, session.caret]).toEqual(['=SUM(A1:B3)', [10, 10]]);
    session.input('=SUM(A1:B3,)', [11, 11]);
    session.pick(cell(4, 4), 'cell');
    expect(session.text).toBe('=SUM(A1:B3,E5)');
  });

  it('goes through the dollar signs of the reference at the caret', () => {
    const session = type('=B2*C3', 3);
    const seen = [1, 2, 3, 4].map(() => {
      session.toggleFixed(layout);
      return session.text;
    });
    expect(seen).toEqual(['=$B$2*C3', '=B$2*C3', '=$B2*C3', '=B2*C3']);
  });

  describe('when the sheet changes', () => {
    const follow = (session: EditSession, patch: SpreadsheetPatch) => {
      session.followLayout(layout, getLayout(applyPatch(INITIAL_DATA, patch)));
      return session;
    };

    it('keeps references on their cells and the caret at its place', () => {
      const session = follow(type('=A9+$B$2*"A9"', 4), insertLines(INITIAL_DATA, 'rows', 1, 2));
      expect([session.text, session.caret]).toEqual(['=A11+$B$4*"A9"', [5, 5]]);
    });

    it('replaces the picked cell at its new place', () => {
      const session = type('=A9+');
      session.pick(cell(9, 0), 'cell');
      follow(session, insertLines(INITIAL_DATA, 'rows', 0, 1));
      session.pick(cell(0, 0), 'cell');
      expect(session.text).toBe('=A10+A1');
    });

    it('marks deleted cells and leaves other texts alone', () => {
      expect(follow(type('=B2+A5'), deleteLines(INITIAL_DATA, 'rows', 1, 1)).text).toBe('=#REF!+A4');
      expect(follow(type('Room A9'), insertLines(INITIAL_DATA, 'rows', 0, 1)).text).toBe('Room A9');
    });
  });
});
