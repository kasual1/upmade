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
  /** Widgets whose object or data it changed. */
  widgetIds: Set<string>;
  /** Widgets it created, which reverting the step removes again. */
  createdIds: Set<string>;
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
 * - Creating a widget is only undone while nobody else has changed it.
 * - A widget's object isn't restored without its data.
 */
export class UpmadeWidgetHistory {
  /** Who changed each widget since it was created or first changed here. */
  private readonly _authors = new Map<string, Set<UpmadeWidgetAuthor>>();

  constructor(
    private readonly _doc: Y.Doc,
    private readonly _objects: Y.Map<any>,
    private readonly _store: UpmadeWidgetDataStore,
  ) {}

  /** Remembers from now on what the steps of this undo manager did. */
  track(undoManager: Y.UndoManager): void {
    const record = ({ stackItem, changedParentTypes }: { stackItem: Step; changedParentTypes: Y.Transaction['changedParentTypes'] }) =>
      this.recordStep(stackItem, changedParentTypes);
    undoManager.on('stack-item-added', record);
    // An open step grew.
    undoManager.on('stack-item-updated', record);
  }

  recordAuthor(id: string, author: UpmadeWidgetAuthor): void {
    const authors = this._authors.get(id);
    if (authors) {
      authors.add(author);
    } else {
      this._authors.set(id, new Set([author]));
    }
  }

  /** Forgets who changed a widget, because a new one gets its ID. */
  forgetAuthors(id: string): void {
    this._authors.delete(id);
  }

  /** Whether the step changed widgets, or widget data only. */
  hasWidgets(step: Step): boolean {
    return this.infoOf(step).widgetIds.size > 0;
  }

  changesOnlyData(step: Step): boolean {
    const { widgetIds, changesObjects } = this.infoOf(step);
    return widgetIds.size > 0 && !changesObjects;
  }

  /** Call it when steps are merged into another one. */
  mergeSteps(target: Step, sources: readonly Step[]): void {
    const info = this.infoOf(target);
    for (const source of sources) {
      const { widgetIds, createdIds, changesObjects } = this.infoOf(source);
      widgetIds.forEach(id => info.widgetIds.add(id));
      createdIds.forEach(id => info.createdIds.add(id));
      info.changesObjects ||= changesObjects;
    }
    target.meta.set(STEP_INFO, info);
  }

  /** Call it when a step becomes the user's: what it changed counts as their change then. `remaining` are the steps its author keeps. */
  moveToUser(step: Step, author: UpmadeWidgetAuthor, remaining: readonly Step[]): void {
    this.infoOf(step).widgetIds.forEach(id => {
      if (!remaining.some(other => this.infoOf(other).widgetIds.has(id))) {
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
    if ((direction === 'undo' || author !== LOCAL_USER) && this.createdAndChanged(step, author).length > 0) {
      return false;
    }
    if (this.hasWidgets(step)) {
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

  private infoOf(step: Step): StepInfo {
    return step.meta.get(STEP_INFO) ?? { widgetIds: new Set<string>(), createdIds: new Set<string>(), changesObjects: false };
  }

  private recordStep(step: Step, changedTypes: Y.Transaction['changedParentTypes']): void {
    const info = this.infoOf(step);
    step.meta.set(STEP_INFO, info);

    for (const event of changedTypes.get(this._store.map) ?? []) {
      if (event.target === this._store.map) {
        event.changes.keys.forEach(({ action }, id) => {
          info.widgetIds.add(id);
          if (action === 'add') {
            info.createdIds.add(id);
          }
        });
      } else {
        const id = this._store.idOf(event.target);
        if (id !== undefined) {
          info.widgetIds.add(id);
        }
      }
    }
    for (const event of changedTypes.get(this._objects) ?? []) {
      info.changesObjects = true;
      event.keys.forEach((_change, id) => {
        if (this._store.has(id)) {
          info.widgetIds.add(id);
        }
      });
    }
  }

  /** The widgets that the step created and that someone else has changed. */
  private createdAndChanged(step: Step, author: UpmadeWidgetAuthor): string[] {
    const isChanged = (id: string) => Array.from(this._authors.get(id) ?? []).some(other => other !== author);
    return Array.from(this.infoOf(step).createdIds).filter(id => this._store.has(id) && isChanged(id));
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

  private keepNewerChanges(step: Step, author: UpmadeWidgetAuthor): void {
    this._doc.transact(transaction => {
      const written = new Set<Y.Item>();
      Y.iterateDeletedStructs(transaction, step.insertions, struct => {
        if (struct instanceof Y.Item) {
          written.add(this.latest(struct));
        }
      });
      step.deletions = this.filter(transaction, step.deletions, item => !this.isOutdated(item, step, written, author));
    });
  }

  /** Whether restoring this deleted item would replace something newer, or a widget's object without its data. */
  private isOutdated(item: Y.Item, step: Step, written: ReadonlySet<Y.Item>, author: UpmadeWidgetAuthor): boolean {
    const key = item.parentSub;
    const parent = item.parent as Y.AbstractType<any>;
    if (key === null) {
      return false;
    }
    if (parent === this._objects) {
      const [stored] = item.content.getContent();
      const entry = this._store.map._map.get(key);
      const isDataRestored = !!entry && Y.isDeleted(step.deletions, entry.id);
      if (isStoredWidget(stored) && !this._store.has(key) && !isDataRestored) {
        return true;
      }
      // The user's last change of an object wins, as it does without widgets.
      if (author === LOCAL_USER) {
        return false;
      }
    }

    let container = parent;
    if (parent._item) {
      const latest = this.latest(parent._item);
      if (latest.deleted) {
        // Yjs restores it together with the map it is in, or not at all.
        return false;
      }
      container = (latest.content as Y.ContentType).type;
    }
    const current = container._map.get(key);
    if (!current) {
      return false;
    }
    return current.deleted ? !Y.isDeleted(step.deletions, current.id) : !written.has(current);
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
