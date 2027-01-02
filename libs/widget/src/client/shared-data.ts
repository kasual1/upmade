import { UPMADE_WIDGET_LIMITS, type UpmadeWidgetJsonPatch } from '../protocol';
import type { UpmadeWidgetChange, UpmadeWidgetChangeOrigin } from '../types';
import { UpmadeWidgetError } from '../shared/errors';
import { copyJsonObject, isEmpty } from '../shared/json';
import { applyPatch, diff, pick } from '../shared/merge-patch';

type Data = Record<string, unknown>;
type Change = UpmadeWidgetChange<Data>;

export interface UpdateOptions {
  group?: string;
  history?: boolean;
}

/** One request to the board: an update, or several of the same group that waited together. */
export interface Update extends UpdateOptions {
  patches: UpmadeWidgetJsonPatch[];
}

interface OpenUpdate extends Update {
  sent: boolean;
  length: number;
  settle: { resolve: () => void; reject: (error: unknown) => void }[];
}

export type SendUpdate = (
  update: Update,
  settle: { resolve: (result: { patch: UpmadeWidgetJsonPatch }) => void; reject: (error: unknown) => void },
) => void;

/** So many updates go out at once at most, which keeps a loop of updates below the board's message limit. */
const MAX_BURST = 50;
/** So many changes may follow from one another at once. More are an endless loop, which would freeze the board. */
const MAX_NESTED = 1000;

const length = (patch: UpmadeWidgetJsonPatch): number => JSON.stringify(patch).length;

const endlessLoop = () =>
  new UpmadeWidgetError({
    code: 'failed',
    message: `One change caused more than ${MAX_NESTED} updates in data.subscribe(). An update there must not always cause the next one.`,
  });

const tooLarge = () =>
  new UpmadeWidgetError({ code: 'too-large', message: 'The change is larger than 1 MB. Split it into several.' });

/** Logs a refused update, so that ignoring the promise doesn't hide the reason or count as an unhandled rejection. */
const logged = (promise: Promise<void>): Promise<void> => {
  promise.catch((error: unknown) => console.warn('[Upmade widget] An update was refused.', error));
  return promise;
};

/**
 * The page's copy of the data. `confirmed` is what the board reported last. `visible` has the updates on top that the
 * board hasn't confirmed yet, so an own change shows at once and isn't overwritten by changes that crossed it.
 */
export class SharedData {
  private confirmed: Data;
  private visible: Data;
  private updates: OpenUpdate[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly listeners = new Set<(change: Change) => void>();
  /** The change that the listeners get right now, and those that wait. */
  private readonly changes: Change[] = [];
  /** How many changes listeners have caused since the last one that came from elsewhere. */
  private nested = 0;

  constructor(
    data: Data,
    private readonly send: SendUpdate,
    private readonly isReadOnly: () => boolean,
  ) {
    this.confirmed = this.visible = applyPatch({}, data);
  }

  get(): Data {
    return this.visible;
  }

  subscribe(listener: (change: Change) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  update(patch: unknown, { group, history }: UpdateOptions = {}): Promise<void> {
    if (this.nested >= MAX_NESTED) {
      // Listeners don't hear of it, or the loop would go on.
      return logged(Promise.reject(endlessLoop()));
    }
    let copy: UpmadeWidgetJsonPatch;
    let size: number;
    try {
      if (this.isReadOnly()) {
        throw new UpmadeWidgetError({ code: 'read-only', message: 'The widget is read-only.' });
      }
      copy = copyJsonObject(patch, true);
      size = length(copy);
      if (size > UPMADE_WIDGET_LIMITS.patches) {
        throw tooLarge();
      }
    } catch (error) {
      const report = () => this.emit({}, 'rejected');
      if (this.changes.length) {
        report();
      } else {
        void Promise.resolve().then(report);
      }
      return logged(Promise.reject(error));
    }
    return logged(
      new Promise((resolve, reject) => {
        const last = this.updates.at(-1);
        if (
          last &&
          !last.sent &&
          group !== undefined &&
          last.group === group &&
          last.history === history &&
          last.length + size <= UPMADE_WIDGET_LIMITS.patches
        ) {
          last.patches.push(copy);
          last.length += size;
          last.settle.push({ resolve, reject });
        } else {
          this.updates.push({
            patches: [copy],
            group,
            history,
            sent: false,
            length: size,
            settle: [{ resolve, reject }],
          });
        }
        this.show(this.changeWithin(copy, this.visible, [copy]), 'self');
        if (this.timer === undefined) {
          this.flush(MAX_BURST);
        }
      }),
    );
  }

  /** Applies a change the board reports. */
  receive(patch: UpmadeWidgetJsonPatch, origin: UpmadeWidgetChangeOrigin): void {
    const change = this.changeWithin(patch, this.confirmed, [patch, ...this.unconfirmed]);
    this.confirmed = applyPatch(this.confirmed, patch);
    this.show(change, origin);
    this.unify();
  }

  /** Sends what is waiting. The next updates wait until the interval is over. */
  flush(limit = Infinity): void {
    const waiting = this.updates.filter(update => !update.sent).slice(0, limit);
    if (!waiting.length) {
      return;
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.flush(MAX_BURST);
    }, UPMADE_WIDGET_LIMITS.updateInterval);
    for (const update of waiting) {
      const { patches, group, history, settle } = update;
      update.sent = true;
      this.send(
        { patches, group, history },
        {
          resolve: result => {
            this.confirm(update, result.patch);
            settle.forEach(({ resolve }) => resolve());
          },
          reject: error => {
            this.updates.splice(this.updates.indexOf(update), 1);
            this.rebase('rejected');
            this.unify();
            settle.forEach(({ reject }) => reject(error));
          },
        },
      );
    }
  }

  private confirm(update: OpenUpdate, patch: UpmadeWidgetJsonPatch): void {
    this.updates.splice(this.updates.indexOf(update), 1);
    const patches = [patch, ...this.unconfirmed];
    // Usually the board did exactly what the page already shows.
    const isExpected = [patch, ...update.patches].every(paths =>
      isEmpty(this.changeWithin(paths, this.confirmed, patches)),
    );
    if (!isExpected || this.updates.length) {
      this.confirmed = applyPatch(this.confirmed, patch);
    }
    if (!isExpected) {
      this.rebase('remote');
    }
    this.unify();
  }

  private get unconfirmed(): UpmadeWidgetJsonPatch[] {
    return this.updates.flatMap(update => update.patches);
  }

  /** What has to change in the visible data, where `paths` point, to show `base` with `patches` on top. */
  private changeWithin(
    paths: UpmadeWidgetJsonPatch,
    base: Data,
    patches: UpmadeWidgetJsonPatch[],
  ): UpmadeWidgetJsonPatch {
    const next = patches.reduce((part, patch) => applyPatch(part, pick(patch, paths)), pick(base, paths));
    return diff(pick(this.visible, paths), next);
  }

  /** Puts the unconfirmed updates on top of the confirmed data again. */
  private rebase(origin: UpmadeWidgetChangeOrigin): void {
    this.show(diff(this.visible, this.unconfirmed.reduce(applyPatch<Data>, this.confirmed)), origin);
  }

  /** Without unconfirmed updates both are equal. Sharing them saves memory and the work of changing both. */
  private unify(): void {
    if (!this.updates.length) {
      this.confirmed = this.visible;
    }
  }

  private show(change: UpmadeWidgetJsonPatch, origin: UpmadeWidgetChangeOrigin): void {
    this.visible = applyPatch(this.visible, change);
    // A refused update is always reported: the widget may have computed with a value that was never visible here.
    if (!isEmpty(change) || origin === 'rejected') {
      this.emit(change, origin);
    }
  }

  /** Changes caused by a listener wait until all listeners know the current one. */
  private emit(patch: UpmadeWidgetJsonPatch, origin: UpmadeWidgetChangeOrigin): void {
    if (this.changes.push({ data: this.visible, patch, origin }) > 1) {
      this.nested++;
      return;
    }
    while (this.changes.length) {
      for (const listener of [...this.listeners]) {
        try {
          listener(this.changes[0]!);
        } catch (error) {
          console.error(error);
        }
      }
      this.changes.shift();
    }
    this.nested = 0;
  }
}

/** The data as a running action sees it: the page's data with the action's own changes, which nobody else sees yet. */
export class StagedData {
  private patches: UpmadeWidgetJsonPatch[] = [];
  private size = 0;
  private base: Data;
  private view: Data;
  private isOpen = true;
  private failure: unknown;

  constructor(private readonly shared: SharedData) {
    this.base = this.view = shared.get();
  }

  get(): Data {
    const base = this.shared.get();
    if (base !== this.base) {
      this.base = base;
      this.view = this.patches.reduce(applyPatch<Data>, base);
    }
    return this.view;
  }

  update(patch: unknown): Promise<void> {
    try {
      if (!this.isOpen) {
        throw new UpmadeWidgetError({ code: 'gone', message: 'The action has already ended.' });
      }
      const copy = copyJsonObject(patch, true);
      this.size += length(copy);
      if (this.size > UPMADE_WIDGET_LIMITS.patches) {
        throw tooLarge();
      }
      this.view = applyPatch(this.get(), copy);
      this.patches.push(copy);
      return Promise.resolve();
    } catch (error) {
      this.failure ??= error;
      return logged(Promise.reject(error));
    }
  }

  /** Ends the action and returns its changes. Throws if one of them was refused, so that no half of them is written. */
  close(): UpmadeWidgetJsonPatch[] {
    const { patches, failure } = this;
    this.isOpen = false;
    this.patches = [];
    this.view = this.base = this.shared.get();
    if (failure !== undefined) {
      throw failure;
    }
    return patches;
  }
}
