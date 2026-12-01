import { UpmadeChatChips, getElementChatChipId } from './chat-chips.class';
import type { UpmadeBaseObject } from '../objects/base-object.class';
import type { UpmadeObjectElementInfo } from '../../interfaces/object-element.interface';
import type { UpmadeChatBoxChip, UpmadeChatChipsChangeEvent } from '../../interfaces/chat-box.interface';

const createObject = (id: string, name = id): UpmadeBaseObject => ({ id, name, __class__: 'UpmadeShape' }) as unknown as UpmadeBaseObject;

const createElement = (selector: string): UpmadeObjectElementInfo => ({ selector, tagName: 'button', classList: [] }) as unknown as UpmadeObjectElementInfo;

const ids = (chips: UpmadeChatBoxChip[]) => chips.map(chip => chip.id);

describe('UpmadeChatChips', () => {
  let changes: UpmadeChatChipsChangeEvent[];
  let referenceable: (object: UpmadeBaseObject) => boolean;
  let chips: UpmadeChatChips;
  const a = createObject('a', 'Alpha');
  const b = createObject('b', 'Beta');

  beforeEach(() => {
    changes = [];
    referenceable = () => true;
    chips = new UpmadeChatChips({
      createChip: (object, _source, element) =>
        referenceable(object) ? { id: 'ignored', label: object.name ?? '', detail: element?.tagName, objectId: 'ignored' } : null,
      onChange: event => changes.push(event),
    });
  });

  describe('selection', () => {
    it('shows a chip for every selected object', () => {
      chips.setSelection([a, b]);

      expect(chips.chips).toEqual([
        { id: 'a', label: 'Alpha', detail: undefined, objectId: 'a', selector: undefined, source: 'selection' },
        { id: 'b', label: 'Beta', detail: undefined, objectId: 'b', selector: undefined, source: 'selection' },
      ]);
      expect(changes).toHaveLength(1);
      expect(ids(changes[0].added)).toEqual(['a', 'b']);
    });

    it('replaces the chips when the selection changes', () => {
      chips.setSelection([a]);
      chips.setSelection([b]);

      expect(ids(chips.chips)).toEqual(['b']);
      expect(ids(changes[1].added)).toEqual(['b']);
      expect(ids(changes[1].removed)).toEqual(['a']);
    });

    it('leaves out objects for which createChip returns null', () => {
      referenceable = object => object.id !== 'b';
      chips.setSelection([a, b]);

      expect(ids(chips.chips)).toEqual(['a']);
    });

    it('shows no selection chips when fromSelection is off', () => {
      chips.configure({ fromSelection: false });
      chips.setSelection([a]);

      expect(chips.chips).toEqual([]);
    });

    it('does not emit when nothing changed', () => {
      chips.setSelection([a]);
      chips.setSelection([a]);
      chips.refresh();

      expect(changes).toHaveLength(1);
    });
  });

  describe('removing', () => {
    it('hides a closed selection chip until its object is selected again', () => {
      chips.setSelection([a, b]);
      chips.remove(['a']);
      expect(ids(chips.chips)).toEqual(['b']);

      chips.setSelection([a, b]);
      expect(ids(chips.chips)).toEqual(['b']);

      chips.setSelection([]);
      chips.setSelection([a]);
      expect(ids(chips.chips)).toEqual(['a']);
    });

    it('clears every chip, including added ones', () => {
      chips.setSelection([a]);
      chips.addChips([{ id: 'custom', label: 'Custom' }], 'api');
      chips.clear();

      expect(chips.chips).toEqual([]);
    });

    it('forgets deleted objects', () => {
      chips.setSelection([a, b]);
      chips.addObjects([createObject('c')], 'api');
      chips.removeObjects(['a', 'c']);

      expect(ids(chips.chips)).toEqual(['b']);
    });
  });

  describe('element picks', () => {
    const play = createElement('#play');
    const next = createElement('#next');
    const playId = getElementChatChipId('a', '#play');
    const nextId = getElementChatChipId('a', '#next');

    it('replaces the object chip with a chip per picked element', () => {
      chips.setSelection([a]);
      chips.pickElement('a', play, false);

      expect(chips.chips).toEqual([{ id: playId, label: 'Alpha', detail: 'button', objectId: 'a', selector: '#play', source: 'element' }]);
    });

    it('replaces the picks with a plain pick and toggles them with a toggling pick', () => {
      chips.setSelection([a]);
      chips.pickElement('a', play, false);
      chips.pickElement('a', next, false);
      expect(ids(chips.chips)).toEqual([nextId]);

      chips.pickElement('a', play, true);
      expect(ids(chips.chips)).toEqual([nextId, playId]);

      chips.pickElement('a', next, true);
      expect(ids(chips.chips)).toEqual([playId]);
    });

    it('brings the object chip back when its last element chip is closed', () => {
      chips.setSelection([a]);
      chips.pickElement('a', play, false);
      chips.remove([playId]);

      expect(ids(chips.chips)).toEqual(['a']);
    });

    it('ignores picks in unselected objects and forgets picks on deselection', () => {
      chips.pickElement('a', play, false);
      chips.setSelection([a]);
      expect(ids(chips.chips)).toEqual(['a']);

      chips.pickElement('a', play, false);
      chips.setSelection([]);
      chips.setSelection([a]);
      expect(ids(chips.chips)).toEqual(['a']);
    });

    it('shows the object chip while element picks are turned off', () => {
      chips.setSelection([a]);
      chips.pickElement('a', play, false);
      chips.configure({ fromElementPicks: false });
      expect(ids(chips.chips)).toEqual(['a']);

      chips.configure({});
      expect(ids(chips.chips)).toEqual([playId]);
    });
  });

  describe('added chips', () => {
    it('keeps added chips after the derived ones across selection changes', () => {
      chips.addObjects([b], 'api');
      chips.setSelection([a]);

      expect(chips.chips.map(chip => [chip.id, chip.source])).toEqual([
        ['a', 'selection'],
        ['b', 'api'],
      ]);
    });

    it('lets a derived chip take the place of an added chip with the same id', () => {
      chips.addObjects([a], 'api');
      chips.setSelection([a]);
      expect(chips.chips.map(chip => chip.source)).toEqual(['selection']);

      chips.setSelection([]);
      expect(chips.chips.map(chip => chip.source)).toEqual(['api']);
    });

    it('rebuilds added object chips on refresh, e.g. after a rename', () => {
      const renamed = createObject('c', 'Before');
      chips.addObjects([renamed], 'api');
      (renamed as { name?: string }).name = 'After';
      chips.refresh();

      expect(chips.chips[0].label).toBe('After');
    });

    it('clears only the given sources', () => {
      chips.setSelection([a]);
      chips.addObjects([b], 'api');
      chips.addChips([{ id: 'custom', label: 'Custom' }], 'api');
      chips.clearSources(['selection']);

      expect(ids(chips.chips)).toEqual(['b', 'custom']);
    });

    it('removes only the added chips of the given source', () => {
      chips.addObjects([a], 'mention');
      chips.addObjects([b], 'api');
      changes = [];

      chips.removeAdded(['a', 'b'], 'mention');
      expect(ids(chips.chips)).toEqual(['b']);
      expect(ids(changes[0].removed)).toEqual(['a']);

      // Nothing of that source left: no change.
      chips.removeAdded(['b'], 'mention');
      expect(changes).toHaveLength(1);
    });
  });

  describe('objects', () => {
    it('lists the objects of the selection and of added object chips once, hidden ones included', () => {
      chips.setSelection([a]);
      chips.addObjects([a, b], 'api');
      chips.addChips([{ id: 'custom', label: 'Custom', objectId: 'x' }], 'api');

      expect(chips.objects.map(object => object.id)).toEqual(['a', 'b']);
    });
  });

  describe('updateObjects', () => {
    it('rebuilds selection and added chips from the new instances', () => {
      chips.setSelection([a]);
      chips.addObjects([b], 'api');
      chips.updateObjects([createObject('a', 'Alpha 2'), createObject('b', 'Beta 2'), createObject('x')]);

      expect(chips.chips.map(chip => [chip.id, chip.label])).toEqual([
        ['a', 'Alpha 2'],
        ['b', 'Beta 2'],
      ]);
    });
  });
});
