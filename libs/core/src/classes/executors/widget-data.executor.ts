import type { UpmadeAgenticCallWidgetAction, UpmadeAgenticUpdateWidgetAction } from '../../interfaces/agentic-action.interface';
import type { UpmadeAgenticActionExecutor, UpmadeAgenticPreparation, UpmadeAgenticRefusal } from '../../types/agentic-action.types';
import type { UpmadeAgenticActionRun } from '../managers/agentic-action-run.class';
import { UpmadeWidgetError } from '../objects/widget-error.class';
import { UpmadeWidgetObject } from '../objects/widget-object.class';
import { assertObjectId } from '../../helpers/agentic-validation.helper';
import type { JsonObject } from '../../helpers/json.helper';
import { findMissingParent, listMissingRemovals, parseJsonObject, refuseWidgetUse, toWidgetRefusal, waitForWidget } from '../../helpers/agentic-widget.helper';

/** The widget must exist and be usable. Whoever else works in it doesn't matter: changes of its data are merged. */
function prepareWidget(run: UpmadeAgenticActionRun, objectId: string, use: 'write' | 'call'): UpmadeAgenticPreparation | UpmadeAgenticRefusal {
  const object = run.map!.findById(objectId);
  if (!(object instanceof UpmadeWidgetObject)) {
    return { reason: 'invalid-target', objectIds: [objectId] };
  }
  return refuseWidgetUse(run.core, object, use) ?? { targetIds: [objectId], referenceIds: [], checkLevel: 'existence' };
}

/** The widget as it is now. Synced changes replace its object. */
function currentWidget(run: UpmadeAgenticActionRun, objectId: string): UpmadeWidgetObject {
  run.assertActive();
  const object = run.map!.findById(objectId);
  return object instanceof UpmadeWidgetObject ? object : run.stop('object-removed', [objectId]);
}

async function clickWidget(run: UpmadeAgenticActionRun, objectId: string): Promise<void> {
  const point = run.cursorManager.resolveTarget({ objectId, anchor: 'center' });
  if (!point) {
    run.stop('object-removed', [objectId]);
  }
  await run.fly(point);
  await run.click();
}

/** Stops the action with a refusal, or because the widget was removed if that is the actual reason. */
function stopWith(run: UpmadeAgenticActionRun, objectId: string, { reason, message }: UpmadeAgenticRefusal): never {
  currentWidget(run, objectId);
  return run.stop(reason, [objectId], message);
}

/** What a patch didn't do, because nothing differs or because it removes what isn't there. */
function describeOmissions(before: JsonObject, patch: JsonObject, change: object): { message: string } | null {
  const missing = listMissingRemovals(before, patch).map(label => `"${label}"`);
  const message = [Object.keys(change).length === 0 && 'Nothing changed.', missing.length > 0 && `There is no ${missing.join(', ')} to remove.`];
  return message.some(Boolean) ? { message: message.filter(Boolean).join(' ') } : null;
}

/** A signal that is aborted when the action ends, however it ends. */
function endOf(run: UpmadeAgenticActionRun): AbortSignal {
  const controller = new AbortController();
  run.onSettle(() => controller.abort());
  return controller.signal;
}

/** `updateWidget`: clicks a widget and changes its data, as one step of the history. */
export const updateWidgetExecutor: UpmadeAgenticActionExecutor<UpmadeAgenticUpdateWidgetAction> = {
  mutates: true,

  validate({ objectId, data }) {
    assertObjectId(objectId, 'objectId');
    parseJsonObject(data, 'data');
  },

  prepare: (run, { objectId }) => prepareWidget(run, objectId, 'write'),

  async execute(run, { objectId, data }) {
    await clickWidget(run, objectId);

    const widget = currentWidget(run, objectId);
    if (widget.availability === 'outdated') {
      const refusal = await waitForWidget(widget, true, endOf(run));
      if (refusal) {
        stopWith(run, objectId, refusal);
      }
    }
    const before = currentWidget(run, objectId).data;
    const patch = parseJsonObject(data, 'data');
    const result = run.mutate(() => run.map!.updateWidgetData(objectId, [patch]));
    if ('error' in result) {
      const refusal = toWidgetRefusal(new UpmadeWidgetError(result.error), objectId);
      const missing = findMissingParent(before, result.error.path);
      stopWith(run, objectId, missing ? { ...refusal, message: `${refusal.message} There is no "${missing}" yet, so this would add it.` } : refusal);
    }
    run.outcomeDetails = describeOmissions(before, patch, result.patch);
    run.finalAttachment = { objectId, anchor: 'center' };
    return [objectId];
  },
};

/**
 * `callWidget`: clicks a widget and runs one of its actions. What the action changes is written in one step after it has
 * succeeded, so an action that fails or is stopped leaves no trace.
 */
export const callWidgetExecutor: UpmadeAgenticActionExecutor<UpmadeAgenticCallWidgetAction> = {
  mutates: true,

  validate({ objectId, action, input }) {
    assertObjectId(objectId, 'objectId');
    if (typeof action !== 'string' || action === '') {
      throw new TypeError('"action" must be the name of one of the widget\'s actions.');
    }
    if (input !== undefined) {
      parseJsonObject(input, 'input');
    }
  },

  prepare(run, { objectId, action }) {
    const preparation = prepareWidget(run, objectId, 'call');
    if ('reason' in preparation) {
      return preparation;
    }
    const names = Object.keys((run.map!.findById(objectId) as UpmadeWidgetObject).definition!.actions ?? {});
    return names.includes(action)
      ? preparation
      : { reason: 'invalid-input', objectIds: [objectId], message: names.length > 0 ? `"action" must be one of ${names.join(', ')}.` : 'This widget has no actions.' };
  },

  async execute(run, { objectId, action, input = {} }) {
    await clickWidget(run, objectId);

    const signal = endOf(run);
    const widget = currentWidget(run, objectId);
    const isReadOnly = widget.definition?.actions?.[action]?.annotations?.readOnlyHint === true;
    const refusal = await waitForWidget(widget, !isReadOnly, signal);
    if (refusal) {
      stopWith(run, objectId, refusal);
    }
    try {
      const output = await currentWidget(run, objectId).session.callAction(action, parseJsonObject(input, 'input'), {
        caller: 'agent',
        signal,
        write: patches => {
          const result = run.mutate(() => run.map!.updateWidgetData(objectId, patches));
          // Here it is the widget that made the mistake, not the caller.
          return 'error' in result && result.error.code !== 'gone' ? { error: { ...result.error, code: 'failed' } } : result;
        },
      });
      run.outcomeDetails = { output };
    } catch (error) {
      stopWith(run, objectId, toWidgetRefusal(error, objectId));
    }
    run.finalAttachment = { objectId, anchor: 'center' };
    return [objectId];
  },
};
