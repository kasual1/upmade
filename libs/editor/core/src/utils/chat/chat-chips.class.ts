import type { UpmadeBaseObject, UpmadeChatBoxChip, UpmadeChatChipSource, UpmadeObjectElementInfo } from '@upmade/core';
import type { UpmadeChatChipsChangeEvent } from './chat-box.interface';

/** Chips added on request rather than derived from the selection. */
export type UpmadeAddedChatChipSource = Extract<UpmadeChatChipSource, 'api' | 'mention'>;

export interface UpmadeChatChipsOptions {
  /**
   * Creates the chip for an object, or for an element picked inside it. Returns `null` to leave it out,
   * e.g. for an object that can't be referenced. Called again on every rebuild.
   */
  createChip: (object: UpmadeBaseObject, source: UpmadeChatChipSource, element?: UpmadeObjectElementInfo) => UpmadeChatBoxChip | null;
  /** Called after the chips changed. */
  onChange?: (event: UpmadeChatChipsChangeEvent) => void;
}

/** An added chip: one for an object, rebuilt like the derived chips, or a custom one kept as it is. */
type UpmadeAddedChatChip =
  | { kind: 'object'; object: UpmadeBaseObject; source: UpmadeAddedChatChipSource; id: string }
  | { kind: 'custom'; chip: UpmadeChatBoxChip };

const getEntryId = (entry: UpmadeAddedChatChip): string => (entry.kind === 'object' ? entry.id : entry.chip.id);

const getEntrySource = (entry: UpmadeAddedChatChip): UpmadeChatChipSource | undefined => (entry.kind === 'object' ? entry.source : entry.chip.source);

/** Separates the object id from the selector in the id of an element chip. */
const ELEMENT_CHIP_ID_SEPARATOR = ' > ';

/** The id of the chip of an element picked inside an object. */
export function getElementChatChipId(objectId: string, selector: string): string {
  return `${objectId}${ELEMENT_CHIP_ID_SEPARATOR}${selector}`;
}

/**
 * The chips above the chat box: one for every selected object, one for every element picked inside a selected
 * object in place of the object's own chip, followed by chips added through the API.
 *
 * Selection and element chips are derived and rebuilt whenever the selection or the picks change. Closing one
 * hides it until its object is selected again; closing the last element chip of an object brings back the
 * object's chip. Added chips stay until they are removed. A derived chip takes the place of an added chip with
 * the same id, which comes back once the derived one is gone.
 */
export class UpmadeChatChips {
  private readonly _options: UpmadeChatChipsOptions;
  private _chips: UpmadeChatBoxChip[] = [];
  private _selection: UpmadeBaseObject[] = [];
  /** Picked elements per selected object, in pick order. */
  private readonly _picks = new Map<string, UpmadeObjectElementInfo[]>();
  /** Ids of derived chips the user closed, forgotten when their object is deselected. */
  private readonly _dismissed = new Set<string>();
  private _added: UpmadeAddedChatChip[] = [];
  private _fromSelection = true;
  private _fromElementPicks = true;

  constructor(options: UpmadeChatChipsOptions) {
    this._options = options;
  }

  /** All chips, in the order they are shown. */
  get chips(): UpmadeChatBoxChip[] {
    return this._chips;
  }

  /** The objects the chips are built from, each once: the selected ones and those of added object chips, hidden or shown. */
  get objects(): UpmadeBaseObject[] {
    const objects = new Map<string, UpmadeBaseObject>();
    for (const object of this._selection) {
      objects.set(object.id, object);
    }
    for (const entry of this._added) {
      if (entry.kind === 'object' && !objects.has(entry.id)) {
        objects.set(entry.id, entry.object);
      }
    }
    return [...objects.values()];
  }

  /** Turns the derived sources on or off. Picks are kept, so turning element picks on again shows them. */
  configure({ fromSelection = true, fromElementPicks = true }: { fromSelection?: boolean; fromElementPicks?: boolean }): void {
    this._fromSelection = fromSelection;
    this._fromElementPicks = fromElementPicks;
    this.refresh();
  }

  /** Replaces the selected objects. Picks and closed chips of deselected objects are forgotten. */
  setSelection(objects: UpmadeBaseObject[]): void {
    const selectedIds = new Set(objects.map(object => object.id));
    for (const objectId of [...this._picks.keys()]) {
      if (!selectedIds.has(objectId)) {
        this._picks.delete(objectId);
      }
    }
    for (const id of [...this._dismissed]) {
      if (!selectedIds.has(this.objectIdOfDerivedChip(id))) {
        this._dismissed.delete(id);
      }
    }
    this._selection = [...objects];
    this.refresh();
  }

  /**
   * Records an element picked inside a selected object. A plain pick replaces the object's picks; a toggling
   * pick (Cmd, Ctrl or Shift held) adds the element or removes it again. Picks in unselected objects are ignored.
   */
  pickElement(objectId: string, element: UpmadeObjectElementInfo, toggle: boolean): void {
    if (!this._selection.some(object => object.id === objectId)) {
      return;
    }
    const current = this._picks.get(objectId) ?? [];
    const isPicked = current.some(picked => picked.selector === element.selector);
    let next = [element];
    if (toggle) {
      next = isPicked ? current.filter(picked => picked.selector !== element.selector) : [...current, element];
    }
    this._picks.set(objectId, next);
    this._dismissed.delete(getElementChatChipId(objectId, element.selector));
    this.refresh();
  }

  /** Adds chips for objects. Objects that already have an added chip keep it. */
  addObjects(objects: UpmadeBaseObject[], source: UpmadeAddedChatChipSource): void {
    const existing = new Set(this._added.map(getEntryId));
    for (const object of objects) {
      if (!existing.has(object.id)) {
        existing.add(object.id);
        this._added.push({ kind: 'object', object, source, id: object.id });
      }
    }
    this.refresh();
  }

  /** Adds custom chips, shown as they are. A chip with the id of an added chip replaces it. */
  addChips(chips: UpmadeChatBoxChip[], source: UpmadeAddedChatChipSource): void {
    for (const chip of chips) {
      const entry: UpmadeAddedChatChip = { kind: 'custom', chip: { ...chip, source } };
      const index = this._added.findIndex(added => getEntryId(added) === chip.id);
      if (index >= 0) {
        this._added[index] = entry;
      } else {
        this._added.push(entry);
      }
    }
    this.refresh();
  }

  /**
   * Replaces the chips added with `source` by chips for `objects`, then `chips`, in one change. Chips of other
   * sources stay.
   */
  replaceAdded(objects: UpmadeBaseObject[], chips: UpmadeChatBoxChip[], source: UpmadeAddedChatChipSource): void {
    const kept = this._added.filter(entry => getEntrySource(entry) !== source);
    const ids = new Set<string>();
    const added: UpmadeAddedChatChip[] = [];
    for (const object of objects) {
      if (!ids.has(object.id)) {
        ids.add(object.id);
        added.push({ kind: 'object', object, source, id: object.id });
      }
    }
    for (const chip of chips) {
      const entry: UpmadeAddedChatChip = { kind: 'custom', chip: { ...chip, source } };
      const index = added.findIndex(other => getEntryId(other) === chip.id);
      if (index >= 0) {
        added[index] = entry;
      } else {
        ids.add(chip.id);
        added.push(entry);
      }
    }
    // A kept chip of another source with the same id gives way, as `addChips()` replaces it.
    this._added = [...kept.filter(entry => !ids.has(getEntryId(entry))), ...added];
    this.refresh();
  }

  /** Removes chips by id, the way closing them does. */
  remove(ids: string[]): void {
    const removing = new Set(ids);
    for (const chip of this._chips) {
      if (removing.has(chip.id)) {
        this.dismissDerivedChip(chip);
      }
    }
    this._added = this._added.filter(entry => !removing.has(getEntryId(entry)));
    this.refresh();
  }

  /**
   * Removes the chips added with `source` (`addObjects()`, `addChips()`) by id, e.g. the chip of an object whose mention
   * left the chat box's text. Chips of other sources stay, also a selection chip of the same object.
   */
  removeAdded(ids: string[], source: UpmadeAddedChatChipSource): void {
    const removing = new Set(ids);
    const before = this._added.length;
    this._added = this._added.filter(entry => !removing.has(getEntryId(entry)) || getEntrySource(entry) !== source);
    if (this._added.length !== before) {
      this.refresh();
    }
  }

  /** Hides a selection or element chip until its object is selected again; added chips are left alone. */
  private dismissDerivedChip(chip: UpmadeChatBoxChip): void {
    if (chip.source === 'element' && chip.objectId) {
      const rest = (this._picks.get(chip.objectId) ?? []).filter(picked => picked.selector !== chip.selector);
      this._picks.set(chip.objectId, rest);
      this._dismissed.add(chip.id);
    } else if (chip.source === 'selection') {
      this._dismissed.add(chip.id);
    }
  }

  /** Removes every chip. Selected objects get their chips back when they are selected again. */
  clear(): void {
    for (const object of this._selection) {
      this._dismissed.add(object.id);
      for (const picked of this._picks.get(object.id) ?? []) {
        this._dismissed.add(getElementChatChipId(object.id, picked.selector));
      }
    }
    this._picks.clear();
    this._added = [];
    this.refresh();
  }

  /**
   * Removes the chips of the given sources, e.g. after a prompt was sent: selection and element chips are hidden as
   * if closed, added chips of those sources go, also when hidden behind another chip of their object. Chips of other
   * sources stay.
   */
  clearSources(sources: readonly UpmadeChatChipSource[]): void {
    for (const chip of this._chips) {
      if (chip.source && sources.includes(chip.source)) {
        this.dismissDerivedChip(chip);
      }
    }
    this._added = this._added.filter(entry => {
      const source = getEntrySource(entry);
      return !source || !sources.includes(source);
    });
    this.refresh();
  }

  /** Forgets objects that were deleted, with their picks and added chips. */
  removeObjects(objectIds: string[]): void {
    const removed = new Set(objectIds);
    for (const objectId of objectIds) {
      this._picks.delete(objectId);
    }
    this._selection = this._selection.filter(object => !removed.has(object.id));
    this._added = this._added.filter(entry => (entry.kind === 'object' ? !removed.has(entry.object.id) : !entry.chip.objectId || !removed.has(entry.chip.objectId)));
    this.refresh();
  }

  /** Swaps in new instances of objects, e.g. after an undo or a remote change replaced them, and rebuilds the chips. */
  updateObjects(objects: UpmadeBaseObject[]): void {
    const byId = new Map(objects.map(object => [object.id, object]));
    this._selection = this._selection.map(object => byId.get(object.id) ?? object);
    this._added = this._added.map(entry => (entry.kind === 'object' && byId.has(entry.id) ? { ...entry, object: byId.get(entry.id)! } : entry));
    this.refresh();
  }

  /** Rebuilds the chips, e.g. after an object was renamed or the configuration changed. */
  refresh(): void {
    const derived = this._fromSelection ? this._selection.flatMap(object => this.createDerivedChips(object)) : [];
    const chips = [...derived.filter(chip => !this._dismissed.has(chip.id))];
    const ids = new Set(chips.map(chip => chip.id));
    for (const entry of this._added) {
      const chip = entry.kind === 'object' ? this.createChip(entry.object, entry.source) : entry.chip;
      if (chip && !ids.has(chip.id)) {
        ids.add(chip.id);
        chips.push(chip);
      }
    }
    this.setChips(chips);
  }

  private createDerivedChips(object: UpmadeBaseObject): UpmadeChatBoxChip[] {
    const picks = this._fromElementPicks ? (this._picks.get(object.id) ?? []) : [];
    if (picks.length === 0) {
      const chip = this.createChip(object, 'selection');
      return chip ? [chip] : [];
    }
    return picks.map(element => this.createChip(object, 'element', element)).filter((chip): chip is UpmadeChatBoxChip => !!chip);
  }

  /** Creates a chip and fixes the fields the chips depend on, whatever `createChip` returned. */
  private createChip(object: UpmadeBaseObject, source: UpmadeChatChipSource, element?: UpmadeObjectElementInfo): UpmadeChatBoxChip | null {
    const chip = this._options.createChip(object, source, element);
    if (!chip) {
      return null;
    }
    return {
      ...chip,
      id: element ? getElementChatChipId(object.id, element.selector) : object.id,
      objectId: object.id,
      selector: element?.selector,
      source,
    };
  }

  private objectIdOfDerivedChip(id: string): string {
    const index = id.indexOf(ELEMENT_CHIP_ID_SEPARATOR);
    return index >= 0 ? id.slice(0, index) : id;
  }

  private setChips(next: UpmadeChatBoxChip[]): void {
    const previous = this._chips;
    if (areChipsEqual(previous, next)) {
      return;
    }
    this._chips = next;
    const previousIds = new Set(previous.map(chip => chip.id));
    const nextIds = new Set(next.map(chip => chip.id));
    this._options.onChange?.({
      chips: [...next],
      added: next.filter(chip => !previousIds.has(chip.id)),
      removed: previous.filter(chip => !nextIds.has(chip.id)),
    });
  }
}

const CHIP_KEYS: (keyof UpmadeChatBoxChip)[] = ['id', 'label', 'detail', 'hint', 'icon', 'objectId', 'selector', 'source', 'agentId', 'color'];

function areChipsEqual(a: UpmadeChatBoxChip[], b: UpmadeChatBoxChip[]): boolean {
  return a.length === b.length && a.every((chip, index) => CHIP_KEYS.every(key => chip[key] === b[index][key]));
}
