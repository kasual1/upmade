import { JsonHelper, type JsonValue } from '../../helpers/json.helper';
import { JsonSchemaHelper } from '../../helpers/json-schema.helper';
import { ObjectHelper } from '../../helpers/object.helper';
import type { UpmadeJsonSchema, UpmadeWidgetServiceContext } from '../../interfaces/widget.interface';
import type { UpmadeRegisteredWidget } from '../registries/widget.registry';
import { UpmadeWidgetError } from './widget-error.class';

/** Longest message of a failed service that is passed on. */
const MAX_MESSAGE = 2_000;

/** An action or export that is running, and who started it. */
interface Work {
  caller: 'agent' | 'app';
  /** Aborts when it was stopped or has taken too long. */
  signal: AbortSignal;
}

/** Runs the app's services for one widget. */
export class UpmadeWidgetServiceCalls {
  private readonly _running = new Set<Work>();

  constructor(private readonly _objectId: string) {}

  /**
   * Who started what the widget is doing. A page can't say which call belongs to which action, so everything during an
   * agent's action counts as the agent's.
   */
  get caller(): UpmadeWidgetServiceContext['caller'] {
    const callers = new Set([...this._running].map(({ caller }) => caller));
    return callers.has('agent') ? 'agent' : callers.has('app') ? 'app' : 'user';
  }

  /** Runs an action or export. What the widget calls meanwhile is part of it. */
  async during<V>(work: Work, run: () => Promise<V>): Promise<V> {
    this._running.add(work);
    try {
      return await run();
    } finally {
      this._running.delete(work);
    }
  }

  /**
   * Calls a service and returns its result. Files are passed on as they are. Rejects with an `UpmadeWidgetError` if the
   * app doesn't provide the service, if the input or the result doesn't match its schema and if the service fails.
   */
  async call(widget: UpmadeRegisteredWidget | undefined, name: string, input: unknown, signal: AbortSignal): Promise<unknown> {
    const service = widget?.services.get(name);
    if (!service) {
      throw new UpmadeWidgetError({ code: 'not-allowed', message: `The app doesn't provide the service "${name}".` });
    }
    const { id, permissions } = widget!.definition;
    const { inputSchema, outputSchema } = permissions!.services![name];
    const given = input ?? {};
    const inputError = findError(inputSchema, given, 'input');
    if (inputError) {
      throw new UpmadeWidgetError({ code: 'invalid', ...inputError });
    }

    const controller = new AbortController();
    const release = this.connect(controller, signal);
    try {
      const output = await abortable(controller.signal, async () => service(given, { objectId: this._objectId, caller: this.caller, signal: controller.signal }));
      const outputError = output === undefined && !outputSchema ? null : findError(outputSchema, output, 'output');
      if (outputError) {
        throw new Error(`The service "${name}" returned an invalid result. ${outputError.message}`);
      }
      return output;
    } catch (error) {
      if (controller.signal.aborted) {
        throw new UpmadeWidgetError({ code: 'failed', message: `The service "${name}" was cancelled.` });
      }
      console.error(`[Upmade] The service "${name}" of the widget "${id}" failed:`, error);
      const message = error instanceof Error && error.message ? error.message : `The service "${name}" failed.`;
      throw new UpmadeWidgetError({ code: 'failed', message: message.slice(0, MAX_MESSAGE) });
    } finally {
      release();
    }
  }

  /** Aborts a call when the widget cancels it or is removed, and when everything it can be part of was stopped. */
  private connect(controller: AbortController, signal: AbortSignal): () => void {
    const work = [...this._running].map(running => running.signal);
    const cancel = (): void => controller.abort(signal.reason);
    const stop = (): void => {
      if (work.every(({ aborted }) => aborted)) {
        controller.abort(work[0].reason);
      }
    };
    signal.addEventListener('abort', cancel);
    work.forEach(part => part.addEventListener('abort', stop));
    return () => {
      signal.removeEventListener('abort', cancel);
      work.forEach(part => part.removeEventListener('abort', stop));
    };
  }
}

/** Rejects as soon as the signal aborts, also if the work goes on. */
function abortable<V>(signal: AbortSignal, run: () => Promise<V>): Promise<V> {
  return new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    run().then(resolve, reject);
  });
}

/** Why a value can't be passed on, or `null` if it can. */
function findError(schema: UpmadeJsonSchema | undefined, value: unknown, root: 'input' | 'output'): { message: string; path?: string } | null {
  let copy: JsonValue;
  try {
    copy = JsonHelper.copy(describeFiles(value), { root });
  } catch ({ message, path }) {
    return { message, path };
  }
  const errors = schema ? JsonSchemaHelper.validate(schema, copy, root) : [];
  return errors.length > 0 ? { message: errors.map(({ message }) => message).join(' '), path: errors[0].path } : null;
}

/** The value as schemas see it: a file is an object with its `type` and `size`. Leaves out what JSON would leave out. */
function describeFiles(value: unknown): unknown {
  if (value instanceof Blob) {
    return { type: value.type, size: value.size };
  }
  if (Array.isArray(value)) {
    return value.map(describeFiles);
  }
  if (ObjectHelper.isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(([key, entry]) => [key, describeFiles(entry)]),
    );
  }
  return value;
}
