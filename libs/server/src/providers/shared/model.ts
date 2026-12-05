import { UpmadeChatError } from '../../errors';
import type { UpmadeChatRequest, UpmadeChatStreamEvent } from '../../protocol';
import type { UpmadeChatModel, UpmadeChatModelOptions, UpmadeChatUsage } from '../../types';
import { readEnv } from './env';
import { post, ProviderError } from './post';

/** Tokens as a provider adapter reports them; the model loop adds the provider and the model. */
export type StepUsage = Omit<UpmadeChatUsage, 'provider' | 'model'>;

export interface ProviderRequest {
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

export interface ReadContext {
  /** The model that answers, which can be a fallback model. Model-bound provider data records it. */
  model: string;
  signal: AbortSignal;
  /** Report the step's tokens once, before `finish`. */
  onUsage(usage: StepUsage): void;
}

/** What makes a provider: how to build its request and how to read its answer. */
export interface ProviderSpec {
  provider: string;
  /** The provider's name in messages, e.g. `'Gemini'`. */
  displayName: string;
  /** Environment variables that hold the key, in order. */
  envKeys: readonly string[];
  /** Builds the request for one model. Model-bound data from earlier answers only goes back to the model that wrote it. */
  request(args: {
    model: string;
    request: UpmadeChatRequest;
    apiKey: string;
    options: UpmadeChatModelOptions;
  }): ProviderRequest;
  /**
   * Reads the provider's streamed answer into Upmade events, ending with `finish`. Throw a `ProviderError` with
   * `busy` for in-stream overload errors before the first event, so that the next fallback model gets its turn.
   */
  read(response: Response, context: ReadContext): AsyncIterable<UpmadeChatStreamEvent>;
}

/**
 * Makes an `UpmadeChatModel` from a provider: resolves the key, tries the model and then each fallback model while
 * they are busy, and stops at the first event: once something was streamed, failures go into the stream.
 */
export function createProviderModel(spec: ProviderSpec, model: string, options: UpmadeChatModelOptions = {}): UpmadeChatModel {
  if (typeof model !== 'string' || !model.trim()) {
    throw new TypeError(`${spec.provider}() needs a model name, e.g. ${spec.provider}('…').`);
  }
  const models = [
    ...new Set([model, ...(options.fallbackModels ?? [])].map(name => String(name).trim()).filter(Boolean)),
  ];

  return {
    provider: spec.provider,
    model: models[0],
    async *stream(request, { signal, onUsage, onRetry }) {
      const apiKey = options.apiKey || spec.envKeys.map(readEnv).find(Boolean);
      if (!apiKey) {
        throw new UpmadeChatError(`The chat is not set up on this server (${spec.envKeys[0]} is missing).`, 503);
      }
      const fetchFn = options.fetch ?? globalThis.fetch;
      for (const [index, current] of models.entries()) {
        const next = models[index + 1];
        const built = spec.request({ model: current, request, apiKey, options });
        let started = false;
        try {
          const response = await post({
            provider: spec.provider,
            displayName: spec.displayName,
            model: current,
            url: built.url,
            headers: { ...built.headers, ...options.headers },
            body: built.body,
            signal,
            fetch: fetchFn,
            onRetry,
          });
          let reported = false;
          const events = spec.read(response, {
            model: current,
            signal,
            onUsage: usage => {
              if (!reported) {
                reported = true;
                onUsage?.({ provider: spec.provider, model: current, ...usage });
              }
            },
          });
          for await (const event of events) {
            started = true;
            yield event;
          }
          return;
        } catch (error) {
          if (signal.aborted) {
            throw error;
          }
          if (!started && next && error instanceof ProviderError && error.busy) {
            onRetry?.({
              provider: spec.provider,
              model: current,
              reason: error.busy,
              status: error.providerStatus,
              message: error.detail,
              nextModel: next,
            });
            continue;
          }
          throw error;
        }
      }
    },
  };
}
