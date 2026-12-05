import { UpmadeChatError } from '../../errors';
import type { UpmadeChatRequest, UpmadeChatStreamEvent } from '../../protocol';
import type { UpmadeChatModel, UpmadeChatModelOptions, UpmadeChatUsage } from '../../types';
import { readEnv } from './env';
import { ATTEMPTS, mergeHeaders, post, ProviderError, RETRY_WAIT_MS, wait } from './post';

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
  /**
   * Report the tokens of this provider call before `finish`, and also when the answer fails or is stopped (from a
   * `finally`): providers bill those too. Only the first report of a call counts.
   */
  onUsage(usage: StepUsage): void;
}

/** What makes a provider: how to build its request and how to read its answer. */
export interface ProviderSpec {
  provider: string;
  /** The provider's name in messages, e.g. `'Gemini'`. */
  displayName: string;
  /** Environment variables that hold the key, in order. */
  envKeys: readonly string[];
  /**
   * Builds the request for one model. Model-bound data from earlier answers only goes back to the model that wrote
   * it.
   */
  request(args: {
    model: string;
    request: UpmadeChatRequest;
    apiKey: string;
    options: UpmadeChatModelOptions;
  }): ProviderRequest;
  /**
   * Reads the provider's streamed answer into Upmade events, ending with `finish`. Throw a `ProviderError` with
   * `busy` for in-stream overload errors before the first event, so that the model is tried once more and then the
   * next fallback model gets its turn.
   */
  read(response: Response, context: ReadContext): AsyncIterable<UpmadeChatStreamEvent>;
}

/**
 * Makes an `UpmadeChatModel` from a provider: resolves the key, tries the model and then each fallback model while
 * they are busy (each model twice), and stops at the first event: once something was streamed, failures go into the
 * stream.
 */
export function createProviderModel(
  spec: ProviderSpec,
  model: string,
  options: UpmadeChatModelOptions = {},
): UpmadeChatModel {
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
      // A given apiKey is used as it is, also when empty: the environment's key is meant for the provider's own
      // endpoint, not for the baseURL the option may have been meant for.
      const ownKey = 'apiKey' in options;
      const apiKey = ownKey ? options.apiKey : spec.envKeys.map(readEnv).find(Boolean);
      if (!apiKey) {
        throw new UpmadeChatError(
          ownKey
            ? 'The chat is not set up on this server (the apiKey option is empty).'
            : `The chat is not set up on this server (${spec.envKeys[0]} is missing).`,
          503,
        );
      }
      const fetchFn = options.fetch ?? globalThis.fetch;
      for (const [index, current] of models.entries()) {
        const next = models[index + 1];
        const built = spec.request({ model: current, request, apiKey, options });
        const headers = mergeHeaders(built.headers, options.headers);
        // Each model gets ATTEMPTS calls in all: post() tries a busy answer again itself, and an overload reported in
        // the stream gets its second try here, if post() didn't use it up.
        let calls = 0;
        const countedFetch: typeof fetch = (input, init) => {
          calls++;
          return fetchFn(input, init);
        };
        for (;;) {
          let answered = false;
          let started = false;
          // A call's usage waits for its first event: a call that is busy before answering anything is tried again
          // or handed to the next model, and only the call that ends the step reports, so a step reports once.
          let pending: StepUsage | undefined;
          let reported = false;
          const report = (usage: StepUsage | undefined): void => {
            if (usage && !reported) {
              reported = true;
              onUsage?.({ provider: spec.provider, model: current, ...usage });
            }
          };
          try {
            const response = await post({
              provider: spec.provider,
              displayName: spec.displayName,
              model: current,
              url: built.url,
              headers,
              body: built.body,
              signal,
              fetch: countedFetch,
              attempts: ATTEMPTS - calls,
              onRetry,
            });
            answered = true;
            const events = spec.read(response, {
              model: current,
              signal,
              onUsage: usage => {
                if (started) {
                  report(usage);
                } else {
                  pending ??= usage;
                }
              },
            });
            for await (const event of events) {
              if (!started) {
                started = true;
                report(pending);
              }
              yield event;
            }
            report(pending);
            return;
          } catch (error) {
            if (signal.aborted || started || !(error instanceof ProviderError) || !error.busy) {
              report(pending);
              throw error;
            }
            const retry = {
              provider: spec.provider,
              model: current,
              reason: error.busy,
              status: error.providerStatus,
              message: error.detail,
            };
            if (answered && calls < ATTEMPTS) {
              onRetry?.({ ...retry, retryInMs: RETRY_WAIT_MS });
              try {
                await wait(RETRY_WAIT_MS, signal);
              } catch (stopped) {
                // Stopped while waiting: this call ends the step after all.
                report(pending);
                throw stopped;
              }
              continue;
            }
            if (!next) {
              report(pending);
              throw error;
            }
            onRetry?.({ ...retry, nextModel: next });
            break;
          }
        }
      }
    },
  };
}
