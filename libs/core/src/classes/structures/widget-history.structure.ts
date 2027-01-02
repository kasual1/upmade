import * as Y from 'yjs';
import { isStoredWidget, type UpmadeWidgetDataStore } from './widget-data-store.structure';

type Step = Y.UndoManager['undoStack'][number];

/** Who changed a widget: a token that is compared by identity, such as an agent's origin. */
export type UpmadeWidgetAuthor = unknown;
/** The person working on this board here. */
export const LOCAL_USER: UpmadeWidgetAuthor = Symbol('local user');
/** Everyone whose changes arrive through a sync provider. */
export const COLLABORATORS: UpmadeWidgetAuthor = Symbol('collaborators');

/** What a step of an undo or redo stack did to widgets. */
interface StepInfo {
  /** When it was made, see `_time`. What undo and redo make has the time of the step they revert. */
  time: number;
  /** Widgets whose object or data it changed, with the version their data had then. Without one if it deleted them. */
  versions: Map<string, number | undefined>;
  /** Widgets it created, which reverting the step removes again, and when. */
  createdIds: Map<string, number>;
  /** Those of them that took the place of a widget, which reverting the step brings back. */
  replacedIds: Set<string>;
  /** Whether it changed anything but widget data. */
  changesObjects: boolean;
}

const STEP_INFO = 'upmade:widgets';

/**
 * Applies the rules for undoing changes to widgets, for the history of the user and those of agents alike:
 *
 * - A value in a widget's data is only restored while it is still the one the step wrote, and so is an object by an
 *   agent. Yjs has an option for this, `ignoreRemoteMapChanges`. But it takes every value as changed once someone else
 *   wrote it at the same time, even if their value lost, and every value as unchanged once the widget was deleted and
 *   restored. So steps with widgets are checked here and applied without that option's protection.
 * - Values of another version of the data don't fit the data as it is now, so they are left alone.
 * - Creating a widget, or replacing it as a whole, is only undone while nobody else has changed it since then.
 * - A widget's object and its data stay together: neither is restored or deleted without the other.
 */
export class UpmadeWidgetHistory {
  /** Who changed each widget, and when they did it last. */
  private readonly _authors = new Map<string, Map<UpmadeWidgetAuthor, number>>();
  /** Counts the changes of widgets. */
  private _time = 0;

  constructor(
    private readonly _doc: Y.Doc,
    private readonly _objects: Y.Map<any>,
    private readonly _store: UpmadeWidgetDataStore,
  ) {}

  /** Remembers from now on what the steps of this undo manager did. */
  track(undoManager: Y.UndoManager): void {
    const record = ({ stackItem, changedParentTypes }: { stackItem: Step; changedParentTypes: Y.Transaction['changedParentTypes'] }) =>
      this.recordStep(stackItem, changedParentTypes, undoManager.currStackItem);
    undoManager.on('stack-item-added', record);
    // An open step grew.
    undoManager.on('stack-item-updated', record);
  }

  recordAuthor(id: string, author: UpmadeWidgetAuthor): void {
    const authors = this._authors.get(id) ?? new Map<UpmadeWidgetAuthor, number>();
    this._authors.set(id, authors.set(author, ++this._time));
  }

  hasWidgets(step: Step): boolean {
    return this.infoOf(step).versions.size > 0;
  }

  /** Whether the step changed nothing but values in the data of widgets. Reverting it never removes a widget. */
  changesOnlyData(step: Step): boolean {
    const { versions, createdIds, changesObjects } = this.infoOf(step);
    return versions.size > 0 && createdIds.size === 0 && !changesObjects;
  }

  /** Call it when steps are merged into an older one. */
  mergeSteps(target: Step, sources: readonly Step[]): void {
    const info = this.infoOf(target);
    for (const source of sources) {
      const { versions, createdIds, replacedIds, changesObjects } = this.infoOf(source);
      versions.forEach((version, id) => info.versions.set(id, info.versions.get(id) ?? version));
      createdIds.forEach((createdAt, id) => info.createdIds.set(id, info.createdIds.get(id) ?? createdAt));
      replacedIds.forEach(id => info.replacedIds.add(id));
      info.changesObjects ||= changesObjects;
    }
    target.meta.set(STEP_INFO, info);
  }

  /** Call it when a step becomes the user's: what it changed counts as their change then. `remaining` are the steps its author keeps. */
  moveToUser(step: Step, author: UpmadeWidgetAuthor, remaining: readonly Step[]): void {
    this.infoOf(step).versions.forEach((_version, id) => {
      if (!remaining.some(other => this.infoOf(other).versions.has(id))) {
        this._authors.get(id)?.delete(author);
      }
      this.recordAuthor(id, LOCAL_USER);
    });
  }

  /**
   * Prepares a step for being undone or redone, by taking out of it what would replace newer changes.
   * @returns `false` if the step must not be applied at all
   */
  prepare(step: Step, direction: 'undo' | 'redo', author: UpmadeWidgetAuthor): boolean {
    // The user deletes the widget on purpose when they redo its deletion.
    const deletesOnPurpose = direction === 'redo' && author === LOCAL_USER;
    const { replacedIds } = this.infoOf(step);
    if (this.createdAndChanged(step, author).some(id => !deletesOnPurpose || replacedIds.has(id))) {
      return false;
    }
    if (this.hasWidgets(step)) {
      this.skipOtherVersions(step);
      this.keepNewerChanges(step, author);
    }
    return true;
  }

  /**
   * Takes the creation of widgets that others have changed out of a step, so the rest of it can be rolled back. Ordinary
   * objects behave like that on their own, because every change replaces them.
   */
  keepChangedWidgets(step: Step, author: UpmadeWidgetAuthor): void {
    const ids = new Set(this.createdAndChanged(step, author));
    if (ids.size === 0) {
      return;
    }
    this._doc.transact(transaction => {
      step.insertions = this.filter(transaction, step.insertions, item => !ids.has(this.widgetIdOf(item)!));
    });
    ids.forEach(id => this.infoOf(step).createdIds.delete(id));
  }

  private infoOf(step: Step, time = this._time): StepInfo {
    return step.meta.get(STEP_INFO) ?? { time, versions: new Map(), createdIds: new Map(), replacedIds: new Set(), changesObjects: false };
  }

  private recordStep(step: Step, changedTypes: Y.Transaction['changedParentTypes'], reverted: Step | null): void {
    const time = reverted ? this.infoOf(reverted).time : this._time;
    const info = this.infoOf(step, time);
    step.meta.set(STEP_INFO, info);
    const addWidget = (id: string) => info.versions.set(id, info.versions.get(id) ?? this._store.get(id)?.version);

    for (const event of changedTypes.get(this._store.map) ?? []) {
      if (event.target === this._store.map) {
        event.changes.keys.forEach(({ action }, id) => {
          addWidget(id);
          if (action !== 'delete') {
            info.createdIds.set(id, info.createdIds.get(id) ?? time);
          }
          if (action === 'update') {
            info.replacedIds.add(id);
          }
        });
      } else {
        const id = this._store.idOf(event.target);
        if (id !== undefined) {
          addWidget(id);
        }
      }
    }
    for (const event of changedTypes.get(this._objects) ?? []) {
      info.changesObjects = true;
      event.keys.forEach((_change, id) => {
        if (isStoredWidget(this._objects.get(id))) {
          addWidget(id);
        }
      });
    }
  }

  /** The widgets that the step created and that someone else has changed since then. */
  private createdAndChanged(step: Step, author: UpmadeWidgetAuthor): string[] {
    const isChanged = (id: string, createdAt: number) => Array.from(this._authors.get(id) ?? []).some(([other, time]) => other !== author && time > createdAt);
    return Array.from(this.infoOf(step).createdIds)
      .filter(([id, createdAt]) => this._store.has(id) && isChanged(id, createdAt))
      .map(([id]) => id);
  }

  /** The widget whose object or data this item belongs to. */
  private widgetIdOf(item: Y.Item): string | undefined {
    const parent = item.parent as Y.AbstractType<any>;
    return parent === this._objects || parent === (this._store.map as Y.AbstractType<any>) ? item.parentSub! : this._store.idOf(parent);
  }

  /** The part of a set of changes whose items are to be kept. Yjs needs a transaction to read one. */
  private filter(transaction: Y.Transaction, changes: Step['insertions'], isKept: (item: Y.Item) => boolean): Step['insertions'] {
    const kept = Y.createDeleteSet();
    Y.iterateDeletedStructs(transaction, changes, struct => {
      if (struct instanceof Y.Item && !isKept(struct)) {
        return;
      }
      const { client, clock } = struct.id;
      const ranges = kept.clients.get(client) ?? [];
      ranges.push({ clock, len: struct.length });
      kept.clients.set(client, ranges);
    });
    return Y.mergeDeleteSets([kept]);
  }

  /** Takes changes inside of data out of a step if the data has another version now. What is restored as a whole is fine. */
  private skipOtherVersions(step: Step): void {
    const ids = new Set<string>();
    this.infoOf(step).versions.forEach((version, id) => {
      const current = this._store.get(id)?.version;
      if (version !== undefined && current !== undefined && version !== current) {
        ids.add(id);
      }
    });
    if (ids.size === 0) {
      return;
    }
    const isKept = (item: Y.Item): boolean => {
      const parent = item.parent as Y.AbstractType<any>;
      return !ids.has(this._store.idOf(parent)!) || this.latest(parent._item!).deleted;
    };
    this._doc.transact(transaction => {
      step.insertions = this.filter(transaction, step.insertions, isKept);
      step.deletions = this.filter(transaction, step.deletions, isKept);
    });
  }

  private keepNewerChanges(step: Step, author: UpmadeWidgetAuthor): void {
    this._doc.transact(transaction => {
      // Yjs joins deleted items. Reading them takes them apart again, so that each can be looked up.
      Y.iterateDeletedStructs(transaction, step.deletions, () => undefined);
      const written = new Set<Y.Item>();
      Y.iterateDeletedStructs(transaction, step.insertions, struct => {
        if (struct instanceof Y.Item) {
          written.add(this.latest(struct));
        }
      });
      step.deletions = this.filter(transaction, step.deletions, item => !this.isOutdated(item, step, written, author));
      this.keepTogether(transaction, step, written);
    });
  }

  /** Makes a step that would restore or delete only the object or only the data of a widget do it with both or none. */
  private keepTogether(transaction: Y.Transaction, step: Step, written: ReadonlySet<Y.Item>): void {
    const restored = new Map<unknown, Set<string | null>>([
      [this._objects, new Set()],
      [this._store.map, new Set()],
    ]);
    Y.iterateDeletedStructs(transaction, step.deletions, struct => {
      if (struct instanceof Y.Item && !Y.isDeleted(step.insertions, struct.id)) {
        restored.get(struct.parent)?.add(struct.parentSub);
      }
    });
    const isLeftAlone = (map: Y.Map<any>, id: string): boolean => {
      const current = map._map.get(id);
      return !!current && !current.deleted && !written.has(current);
    };
    const isDeletedByStep = (map: Y.Map<any>, id: string): boolean => map.has(id) && !isLeftAlone(map, id) && !restored.get(map)!.has(id);
    this.infoOf(step).versions.forEach((_version, id) => {
      const isObjectRestored = restored.get(this._objects)!.has(id);
      if (isObjectRestored !== restored.get(this._store.map)!.has(id)) {
        const [map, other] = isObjectRestored ? [this._objects, this._store.map] : [this._store.map, this._objects];
        if (!isLeftAlone(other, id)) {
          restored.get(map)!.delete(id);
          step.deletions = this.filter(transaction, step.deletions, item => item.parent !== (map as Y.AbstractType<any>) || item.parentSub !== id);
        }
      }
      const object = this._objects._map.get(id);
      const isDataDeleted = isDeletedByStep(this._store.map, id);
      if (!object || object.deleted || isDataDeleted === isDeletedByStep(this._objects, id)) {
        return;
      }
      if (isDataDeleted) {
        const added = Y.createDeleteSet();
        added.clients.set(object.id.client, [{ clock: object.id.clock, len: object.length }]);
        step.insertions = Y.mergeDeleteSets([step.insertions, added]);
      } else {
        step.insertions = this.filter(transaction, step.insertions, item => this.latest(item) !== object);
      }
    });
  }

  /** Whether restoring this deleted item would replace something newer. */
  private isOutdated(item: Y.Item, step: Step, written: ReadonlySet<Y.Item>, author: UpmadeWidgetAuthor): boolean {
    const key = item.parentSub;
    const parent = item.parent as Y.AbstractType<any>;
    if (key === null) {
      return false;
    }
    if (written.has(item)) {
      // The step replaced its own value, which an undo had put back in the meantime.
      return true;
    }
    for (let next = item.right; next; next = next.right) {
      if (Y.isDeleted(step.deletions, next.lastId) && !Y.isDeleted(step.insertions, next.lastId) && !written.has(next)) {
        // Someone else changed it while the step was being made. Their value is restored instead.
        return true;
      }
    }
    // The user's last change of an object wins, as it does without widgets.
    if (parent === this._objects && author === LOCAL_USER) {
      return false;
    }

    let container = parent;
    if (parent._item) {
      const latest = this.latest(parent._item);
      if (latest.deleted) {
        // Yjs restores it together with the map it is in, or not at all. It fails if that map has been cleaned up.
        return latest.redone !== null || !(latest.content instanceof Y.ContentType);
      }
      container = (latest.content as Y.ContentType).type;
    }
    const current = container._map.get(key);
    if (current && !current.deleted) {
      return !written.has(current);
    }
    // Nothing is there now. That is fine if the step had left nothing there either.
    let hasLeftValue = false;
    for (let next = item.right; next; next = next.right) {
      if (Y.isDeleted(step.insertions, next.lastId)) {
        hasLeftValue = !Y.isDeleted(step.deletions, this.latest(next).lastId);
      }
    }
    return hasLeftValue;
  }

  /** The item that undo or redo has put in place of this one, or the item itself. */
  private latest(item: Y.Item): Y.Item {
    let latest = item;
    while (latest.redone) {
      const next = Y.getItem(this._doc.store, latest.redone);
      if (!(next instanceof Y.Item)) {
        break;
      }
      latest = next;
    }
    return latest;
  }
}
