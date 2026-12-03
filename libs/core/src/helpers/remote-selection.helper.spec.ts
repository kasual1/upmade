import { UpmadeSelectionGroup } from '../classes/objects/selection-group.class';
import { getCollaboratorSelections, getSelectionGroupColor, isRemoteSelectionGroup } from './remote-selection.helper';

describe('remote selection helper', () => {
  const group = (props: { objectIds?: string[]; userId?: string; clientId?: number }) =>
    Object.assign(Object.create(UpmadeSelectionGroup.prototype), { objectIds: ['a'], ...props }) as UpmadeSelectionGroup;

  const createCore = (options: { userId?: string; localClientId?: number | null; states?: Array<[number, Record<string, unknown>]>; objects?: unknown[] } = {}) =>
    ({
      user: options.userId === undefined ? { id: 'me' } : { id: options.userId },
      store: {
        objects: {
          localClientId: options.localClientId === undefined ? 1 : options.localClientId,
          awareness: options.states ? { getStates: () => new Map(options.states) } : null,
          filter: (predicate: (object: unknown) => boolean) => (options.objects ?? []).filter(predicate),
        },
      },
    }) as any;

  describe('isRemoteSelectionGroup', () => {
    it("is true for another user's group", () => {
      expect(isRemoteSelectionGroup(createCore(), group({ userId: 'other' }))).toBe(true);
    });

    it("is false for the user's own group in this tab, and one without a user", () => {
      const core = createCore({ states: [[1, {}]] });
      expect(isRemoteSelectionGroup(core, group({ userId: 'me', clientId: 1 }))).toBe(false);
      expect(isRemoteSelectionGroup(core, group({}))).toBe(false);
    });

    it("is true for the user's own group in another connected tab only", () => {
      const core = createCore({ states: [[1, {}], [2, {}]] });
      expect(isRemoteSelectionGroup(core, group({ userId: 'me', clientId: 2 }))).toBe(true);
      expect(isRemoteSelectionGroup(core, group({ userId: 'me', clientId: 3 }))).toBe(false);
    });
  });

  describe('getSelectionGroupColor', () => {
    it("takes the color of the group's tab, else of any tab of its user", () => {
      const core = createCore({
        states: [
          [2, { user: { id: 'other', color: '#111' } }],
          [3, { user: { id: 'other', color: '#222' } }],
          [4, { user: { id: 'third' } }],
        ],
      });
      expect(getSelectionGroupColor(core, group({ userId: 'other', clientId: 3 }))).toBe('#222');
      expect(getSelectionGroupColor(core, group({ userId: 'other', clientId: 9 }))).toBe('#111');
      expect(getSelectionGroupColor(core, group({ userId: 'other' }))).toBe('#111');
      expect(getSelectionGroupColor(core, group({ userId: 'third', clientId: 4 }))).toBeUndefined();
      expect(getSelectionGroupColor(createCore(), group({ userId: 'other' }))).toBeUndefined();
    });
  });

  describe('getCollaboratorSelections', () => {
    it("lists connected collaborators' non-empty selections with their colors", () => {
      const core = createCore({
        states: [[2, { user: { id: 'other', color: 'pink' } }]],
        objects: [
          group({ userId: 'other', clientId: 2, objectIds: ['a', 'b'] }),
          group({ userId: 'other', clientId: 2, objectIds: [] }),
          group({ userId: 'me', clientId: 1, objectIds: ['c'] }),
          group({ userId: 'gone', clientId: 7, objectIds: ['d'] }),
          { id: 'not-a-group' },
        ],
      });
      expect(getCollaboratorSelections(core)).toEqual([{ color: 'pink', objectIds: ['a', 'b'] }]);
    });
  });
});
