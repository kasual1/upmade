import type { UpmadeBaseObject } from '../objects/base-object.class';
import type { UpmadeObjectElementInfo } from '../../interfaces/object-element.interface';
import type { UpmadeChatBoxChip, UpmadeChatChipSource, UpmadeChatChipsChangeEvent } from '../../interfaces/chat-box.interface';

/** Chips added on request rather than derived from the selection. */
export type UpmadeAddedChatChipSource = Extract<UpmadeChatChipSource, 'mention' | 'api'>;

export interface UpmadeChatChipsOptions {
  /**
   * Creates the chip for an object, or for an element picked inside it. Returns `null` to leave it out,
   * e.g. for an object that can't be referenced. Called again on every rebuild.
   */
  createChip: (object: UpmadeBaseObject, source: UpmadeChatChipSource, element?: UpmadeObjectElementInfo) => UpmadeChatBoxChip | null;
  /** Called after the chips changed. */
  onChange?: (event: UpmadeChatChipsChangeEvent) => void;
  /**
   * Called with the ids of mentioned objects (see `setMentions()`) whose chip `remove()` or `clear()` took away,
   * whichever chip showed for the object, e.g. because the user closed it, so the mentions can leave the text as well.
   * Not called by `setMentions()`, `detachMentions()`, `clearSources()` or `removeObjects()`.
   */
  onMentionsRemove?: (objectIds: string[]) => void;
}

/**
 * An added chip: one for an object, rebuilt like the derived chips, or a custom one kept as it is. A mention chip
 * follows the text that mentions its object until it is `detached`, e.g. because the text was sent.
 */
type UpmadeAddedChatChip =
  | { kind: 'object'; object: UpmadeBaseObject; source: UpmadeAddedChatChipSource; id: string; detached?: boolean }
  | { kind: 'custom'; chip: UpmadeChatBoxChip };

const getEntryId = (entry: UpmadeAddedChatChip): string => (entry.kind === 'object' ? entry.id : entry.chip.id);

const getEntrySource = (entry: UpmadeAddedChatChip): UpmadeChatChipSource | undefined => (entry.kind === 'object' ? entry.source : entry.chip.source);

const isMentionEntry = (entry: UpmadeAddedChatChip): boolean => entry.kind === 'object' && entry.source === 'mention';

/** A mention chip that still follows the text. */
const isFollowingMentionEntry = (entry: UpmadeAddedChatChip): entry is Extract<UpmadeAddedChatChip, { kind: 'object' }> =>
  entry.kind === 'object' && entry.source === 'mention' && !entry.detached;

/** Separates the object id from the selector in the id of an element chip. */
const ELEMENT_CHIP_ID_SEPARATOR = ' > ';

/** The id of the chip of an element picked inside an object. */
export function getElementChatChipId(objectId: string, selector: string): string {
  return `${objectId}${ELEMENT_CHIP_ID_SEPARATOR}${selector}`;
}

/**
 * The chips above the chat box: one for every selected object, one for every element picked inside a selected
 * object in place of the object's own chip, followed by chips added for mentions or through the API.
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
  /** Ids of the objects the text mentions, whichever chip shows for them. */
  private _mentionIds = new Set<string>();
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

  /** Adds chips for objects. Objects that already have an added chip keep it; mention chips don't count here. */
  addObjects(objects: UpmadeBaseObject[], source: UpmadeAddedChatChipSource): void {
    const existing = new Set(this._added.filter(entry => source === 'mention' || !isMentionEntry(entry)).map(getEntryId));
    for (const object of objects) {
      if (!existing.has(object.id)) {
        existing.add(object.id);
        this._added.push({ kind: 'object', object, source, id: object.id });
      }
    }
    this.refresh();
  }

  /** Adds custom chips, shown as they are. A chip with the id of an added chip (other than a mention chip) replaces it. */
  addChips(chips: UpmadeChatBoxChip[], source: UpmadeAddedChatChipSource): void {
    for (const chip of chips) {
      const entry: UpmadeAddedChatChip = { kind: 'custom', chip: { ...chip, source } };
      const index = this._added.findIndex(added => !isMentionEntry(added) && getEntryId(added) === chip.id);
      if (index >= 0) {
        this._added[index] = entry;
      } else {
        this._added.push(entry);
      }
    }
    this.refresh();
  }

  /**
   * Sets the objects the text mentions, e.g. in the chat box, with a mention chip for each. Mention chips that stay
   * keep their place. An object that has another chip, such as its selection chip or a chip added through the API,
   * shows that one; its mention chip takes over once the other chip is gone. Closing whichever chip shows for a
   * mentioned object reports it to `onMentionsRemove`.
   */
  setMentions(objects: UpmadeBaseObject[]): void {
    const wanted = new Map(objects.map(object => [object.id, object]));
    this._mentionIds = new Set(wanted.keys());
    const kept: UpmadeAddedChatChip[] = [];
    const following = new Set<string>();
    for (const entry of this._added) {
      if (!isFollowingMentionEntry(entry)) {
        kept.push(entry);
      } else if (wanted.has(entry.id) && !following.has(entry.id)) {
        following.add(entry.id);
        kept.push({ ...entry, object: wanted.get(entry.id)! });
      }
    }
    for (const [id, object] of wanted) {
      if (!following.has(id)) {
        kept.push({ kind: 'object', object, source: 'mention', id });
      }
    }
    this._added = kept;
    this.refresh();
  }

  /**
   * Keeps the mention chips but stops them following the text, e.g. because the text was sent and goes away:
   * `setMentions()` leaves them alone, and closing them no longer reports them. `clearSources(['mention'])` still
   * removes them.
   */
  detachMentions(): void {
    this._mentionIds = new Set();
    this._added = this._added.map(entry => (isFollowingMentionEntry(entry) ? { ...entry, detached: true } : entry));
  }

  /** Removes chips by id, the way closing them does. Mentioned objects whose chip goes are reported to `onMentionsRemove`. */
  remove(ids: string[]): void {
    const removing = new Set(ids);
    for (const chip of this._chips) {
      if (removing.has(chip.id)) {
        this.dismissDerivedChip(chip);
      }
    }
    this._added = this._added.filter(entry => !removing.has(getEntryId(entry)));
    this.refresh();
    this.notifyMentionsRemoved(ids.filter(id => this._mentionIds.has(id)));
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

  private notifyMentionsRemoved(ids: string[]): void {
    if (ids.length === 0) {
      return;
    }
    ids.forEach(id => this._mentionIds.delete(id));
    this._options.onMentionsRemove?.(ids);
  }

  /**
   * Removes every chip. Selected objects get their chips back when they are selected again. Every mentioned object
   * is reported to `onMentionsRemove`.
   */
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
    this.notifyMentionsRemoved([...this._mentionIds]);
  }

  /**
   * Removes the chips of the given sources, e.g. after a prompt was sent: selection and element chips are hidden as
   * if closed, added chips of those sources go, also when hidden behind another chip of their object. Chips of other
   * sources stay, and nothing is reported to `onMentionsRemove`.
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

  /** Forgets objects that were deleted, with their picks, added chips and mentions. */
  removeObjects(objectIds: string[]): void {
    const removed = new Set(objectIds);
    for (const objectId of objectIds) {
      this._picks.delete(objectId);
      this._mentionIds.delete(objectId);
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
    // A mention chip waits behind another added chip of its object, wherever that one was added.
    const otherAddedIds = new Set(this._added.filter(entry => !isMentionEntry(entry)).map(getEntryId));
    for (const entry of this._added) {
      if (isMentionEntry(entry) && otherAddedIds.has(getEntryId(entry))) {
        continue;
      }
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
