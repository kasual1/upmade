import { applyPatch } from '../shared/merge-patch';
import { TestHistory } from './history';

type Data = Record<string, unknown>;

/** A person's data and history; `write` records a step, `others` doesn't. */
function createPerson(start: Data) {
  const history = new TestHistory();
  const person = {
    data: start,
    history,
    write(patch: Data, group?: string) {
      const before = person.data;
      person.data = applyPatch(before, patch);
      history.record(before, person.data, group);
    },
    others: (patch: Data) => void (person.data = applyPatch(person.data, patch)),
    undo: () => (person.data = history.undo(person.data)),
    redo: () => (person.data = history.redo(person.data)),
  };
  return person;
}

describe('TestHistory', () => {
  it('undoes and redoes one update at a time', () => {
    const person = createPerson({ a: 1 });
    person.write({ a: 2 });
    person.write({ b: { c: 1 }, a: null });
    expect(person.undo()).toEqual({ a: 2 });
    expect(person.undo()).toEqual({ a: 1 });
    expect(person.undo()).toEqual({ a: 1 });
    expect(person.redo()).toEqual({ a: 2 });
    expect(person.redo()).toEqual({ b: { c: 1 } });
    expect(person.redo()).toEqual({ b: { c: 1 } });
  });

  it('makes consecutive updates of a group one step', () => {
    const person = createPerson({ x: 0 });
    person.write({ x: 1 }, 'drag');
    person.others({ y: 1 });
    person.write({ x: 2 }, 'drag');
    expect(person.undo()).toEqual({ x: 0, y: 1 });
    person.write({ x: 1 }, 'drag');
    person.write({ z: 1 });
    person.write({ x: 2 }, 'drag');
    expect(person.undo()).toEqual({ x: 1, y: 1, z: 1 });
  });

  it('starts a new step for a group after an undo', () => {
    const person = createPerson({ x: 0 });
    person.write({ x: 1 }, 'drag');
    person.write({ y: 1 });
    person.undo();
    person.write({ x: 2 }, 'drag');
    expect(person.undo()).toEqual({ x: 1 });
  });

  it('forgets what can be redone after a new update', () => {
    const person = createPerson({ x: 0 });
    person.write({ x: 1 });
    person.undo();
    expect(person.history.canRedo).toBe(true);
    person.write({ x: 2 });
    expect(person.history.canRedo).toBe(false);
  });

  it('leaves newer values of others alone', () => {
    const person = createPerson({ a: { text: 'A', done: false } });
    person.write({ a: { text: 'B', done: true } });
    person.others({ a: { text: 'C' } });
    expect(person.undo()).toEqual({ a: { text: 'C', done: false } });
    expect(person.redo()).toEqual({ a: { text: 'C', done: true } });
  });

  it('removes a created object together with what others put into it', () => {
    const person = createPerson({ items: {} });
    person.write({ items: { a: { text: 'A' } } });
    person.others({ items: { a: { done: true }, b: {} } });
    expect(person.undo()).toEqual({ items: { b: {} } });
  });

  it('doesn’t bring back an object that somebody made anew', () => {
    const person = createPerson({ items: { a: { text: 'A' } } });
    person.write({ items: { a: null } });
    person.others({ items: { a: { text: 'B' } } });
    expect(person.undo()).toEqual({ items: { a: { text: 'B' } } });
  });
});
