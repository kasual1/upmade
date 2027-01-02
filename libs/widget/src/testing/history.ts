import type { UpmadeWidgetJsonPatch } from '../protocol';
import { isEmpty, isObject } from '../shared/json';
import { applyPatch, diff } from '../shared/merge-patch';

type Data = Record<string, unknown>;

/** What each write of an undo step changed, in order. */
type Step = { before: Data; after: Data }[];

const isEqual = (a: unknown, b: unknown): boolean => isEmpty(diff({ value: a }, { value: b }));

/** Turns `from` into `to`, but only where `data` still has the value of `from`: later changes of others stay. */
function revert(data: Data, from: Data, to: Data): UpmadeWidgetJsonPatch {
  const patch: UpmadeWidgetJsonPatch = {};
  for (const key of Object.keys(diff(from, to))) {
    const [current, old, next] = [data[key], from[key], to[key]];
    if (isObject(old) && isObject(next)) {
      const inner = isObject(current) ? revert(current, old, next) : {};
      if (!isEmpty(inner)) {
        patch[key] = inner;
      }
    } else if (isEqual(current, old) || (next === undefined && isObject(old) && isObject(current))) {
      // Undoing the creation of an object also removes what others put into it.
      patch[key] = next ?? null;
    }
  }
  return patch;
}

/** The undo steps of one person, as the board keeps them: one per update, or one per group of updates. */
export class TestHistory {
  private readonly undoSteps: Step[] = [];
  private readonly redoSteps: Step[] = [];
  /** The group that can still join the last step. */
  private openGroup: string | undefined;

  get canUndo(): boolean {
    return this.undoSteps.length > 0;
  }

  get canRedo(): boolean {
    return this.redoSteps.length > 0;
  }

  record(before: Data, after: Data, group?: string): void {
    if (group !== undefined && group === this.openGroup) {
      this.undoSteps.at(-1)!.push({ before, after });
    } else {
      this.undoSteps.push([{ before, after }]);
    }
    this.openGroup = group;
    this.redoSteps.length = 0;
  }

  /** `data` after the last step is undone. */
  undo(data: Data): Data {
    const step = this.undoSteps.pop() ?? [];
    if (step.length) {
      this.redoSteps.push(step);
      this.openGroup = undefined;
    }
    return step.reduceRight((current, { before, after }) => applyPatch(current, revert(current, after, before)), data);
  }

  redo(data: Data): Data {
    const step = this.redoSteps.pop() ?? [];
    if (step.length) {
      this.undoSteps.push(step);
      this.openGroup = undefined;
    }
    return step.reduce((current, { before, after }) => applyPatch(current, revert(current, before, after)), data);
  }
}
