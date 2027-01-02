#!/usr/bin/env node
/*
 * Live smoke test of @upmade/server against the real providers. Manual only, never in CI: it needs real API keys,
 * costs a few cents, and the models' answers vary. Run it before a release, against the built package:
 *
 *   npm run build -w libs/server
 *   ANTHROPIC_API_KEY=… OPENAI_API_KEY=… GEMINI_API_KEY=… node libs/server/scripts/live-smoke.mjs
 *
 * Name providers to run only their cases, e.g. `node libs/server/scripts/live-smoke.mjs anthropic`.
 *
 * A provider whose key is missing is skipped. The models can be changed with SMOKE_ANTHROPIC_MODEL,
 * SMOKE_ANTHROPIC_FALLBACK_MODEL, SMOKE_OPENAI_MODEL and SMOKE_GEMINI_MODEL. Prints PASS, FAIL or SKIP per case and
 * exits with 1 when a case failed or nothing ran.
 */

const DIST = new URL('../dist/esm/index.mjs', import.meta.url);

let server;
try {
  server = await import(DIST.href);
} catch (error) {
  console.error(`Could not load ${DIST.pathname}: ${error instanceof Error ? error.message : error}`);
  console.error('Build the package first: npm run build -w libs/server');
  process.exit(1);
}
const { anthropic, createChatHandler, gemini, openai } = server;

const ANTHROPIC_MODEL = process.env.SMOKE_ANTHROPIC_MODEL ?? 'claude-haiku-5-5';
// Model B of the fallback case: another model that takes adaptive thinking.
const ANTHROPIC_FALLBACK_MODEL = process.env.SMOKE_ANTHROPIC_FALLBACK_MODEL ?? 'claude-sonnet-5-5';
const OPENAI_MODEL = process.env.SMOKE_OPENAI_MODEL ?? 'gpt-5.5-mini';
const GEMINI_MODEL = process.env.SMOKE_GEMINI_MODEL ?? 'gemini-flash-lite-latest';
/** A model name that the fake fetch of the Gemini fallback case answers as overloaded. */
const BUSY_GEMINI_MODEL = 'upmade-smoke-busy-model';

/** How long one model step may take before the case fails. */
const STEP_TIMEOUT_MS = 120_000;

const TOOLS = [
  {
    name: 'get_time',
    description: 'Returns the current time as JSON, e.g. {"time":"09:30"}.',
    inputSchema: { type: 'object', properties: {} },
  },
];
/** A tool whose `input` can have any keys, as call_widget of the canvas tools. */
const callWidget = input => ({
  name: 'call_widget',
  description: "Runs one of a widget's actions. The action add_items takes the input {\"texts\": [\"…\"]}.",
  inputSchema: {
    type: 'object',
    properties: { action: { type: 'string', description: 'Name of the action.' }, input },
    required: ['action', 'input'],
    additionalProperties: false,
  },
});
const PROMPT = 'Call get_time once, then answer with the time it returns.';
const TIME_RESULT = '{"time":"12:00"}';
const THINKING = { thinking: { type: 'adaptive' } };

/** A failed expectation of a case. `step` is the model step it failed in; `rejected` means the handler refused it. */
class SmokeFailure extends Error {
  constructor(message, { step, rejected = false } = {}) {
    super(message);
    this.step = step;
    this.rejected = rejected;
  }
}

function expect(condition, message, step) {
  if (!condition) {
    throw new SmokeFailure(message, { step });
  }
}

// ─── Cases ──────────────────────────────────────────────────────────────────────────────────────────────────────

const cases = [];

function add(provider, envKeys, name, run) {
  cases.push({ provider, envKeys, name, run });
}

for (const [provider, envKeys, model] of [
  ['anthropic', ['ANTHROPIC_API_KEY'], () => anthropic(ANTHROPIC_MODEL)],
  ['openai', ['OPENAI_API_KEY'], () => openai(OPENAI_MODEL)],
  ['gemini', ['GEMINI_API_KEY', 'GOOGLE_API_KEY'], () => gemini(GEMINI_MODEL)],
]) {
  add(provider, envKeys, `tool round trip (${model().model})`, async report => {
    await roundTrip(report, { model: model() });
  });
  add(provider, envKeys, `free input of a widget's action (${model().model})`, async report => {
    const text = 'Add the tasks "Pack" and "Say \\"hi\\" to Zoë" with one call of call_widget.';
    const messages = [{ role: 'user', parts: [{ type: 'text', text }] }];
    const inputFor = async (number, schema) => {
      const { message, stopReason } = await step(report, number, model(), messages, undefined, [callWidget(schema)]);
      const call = message.parts.find(part => part.type === 'tool-call');
      expect(call, `Step ${number} made no tool call (${stopReason}): ${quote(textOf(message))}`, number);
      return call.input.input;
    };

    const input = await inputFor(1, { type: 'string', description: "The action's input. A JSON object, written as a string." });
    expect(typeof input === 'string', `The input is no string: ${JSON.stringify(input)}`, 1);
    const { texts } = JSON.parse(input);
    expect(texts?.length === 2 && texts[1].includes('Zoë'), `The input is not what was asked for: ${input}`, 1);

    // The canvas tools don't rely on this, but take objects too.
    try {
      const open = await inputFor(2, { type: 'object', description: "The action's input." });
      report.note(`declared as an open object, the input arrives as ${JSON.stringify(open)}`);
    } catch (error) {
      report.note(`declared as an open object, it fails: ${messageOf(error)}`);
    }
  });
}

add('anthropic', ['ANTHROPIC_API_KEY'], `tool round trip with adaptive thinking (${ANTHROPIC_MODEL})`, async report => {
  const { first } = await roundTrip(report, { model: anthropic(ANTHROPIC_MODEL, { params: THINKING }) });
  report.note(`step 1 thinking blocks: ${thinkingBlocks(first.message.providerData?.anthropic?.content)}`);
});

add(
  'anthropic',
  ['ANTHROPIC_API_KEY'],
  `stopped after the first tool call, with thinking (${ANTHROPIC_MODEL})`,
  async report => {
    // A stopped answer keeps the parts up to the call that ran, but has no finish data: the thinking before the call
    // goes back from the call's own providerData.
    const model = anthropic(ANTHROPIC_MODEL, { params: THINKING });
    const { first } = await roundTrip(report, {
      model,
      continueWith: message => {
        const index = message.parts.findIndex(part => part.type === 'tool-call');
        return { role: 'assistant', parts: message.parts.slice(0, index + 1) };
      },
    });
    const call = first.message.parts.find(part => part.type === 'tool-call');
    const blocks = thinkingBlocks(call?.providerData?.anthropic?.blocks);
    report.note(`thinking blocks on the first call: ${blocks}`);
    if (!blocks) {
      report.note('Claude did not think before the call, so this run did not send per-call thinking back.');
    }
  },
);

add(
  'anthropic',
  ['ANTHROPIC_API_KEY'],
  `fallback mid tool loop with thinking (${ANTHROPIC_MODEL} busy → ${ANTHROPIC_FALLBACK_MODEL})`,
  async report => {
    expect(ANTHROPIC_FALLBACK_MODEL !== ANTHROPIC_MODEL, 'SMOKE_ANTHROPIC_FALLBACK_MODEL must differ from the model.');
    // A real bogus model name answers 404, which is not busy: a fake 529 makes model A busy instead.
    const busy = busyFetch(body => body?.model === ANTHROPIC_MODEL, 529, {
      type: 'error',
      error: { type: 'overloaded_error', message: 'Overloaded (simulated by live-smoke)' },
    });
    try {
      await roundTrip(report, {
        model: anthropic(ANTHROPIC_MODEL, { params: THINKING }),
        // Step 2 continues the tool loop that model A began, with A's thinking: A is busy, so B takes over.
        secondModel: anthropic(ANTHROPIC_MODEL, {
          params: THINKING,
          fallbackModels: [ANTHROPIC_FALLBACK_MODEL],
          fetch: busy.fetch,
        }),
        secondFrom: ANTHROPIC_FALLBACK_MODEL,
      });
    } catch (error) {
      if (error instanceof SmokeFailure && error.step === 2 && error.rejected && busy.refused()) {
        throw new SmokeFailure(
          `${ANTHROPIC_FALLBACK_MODEL} rejected the continuation. ${error.message}\n` +
            'fallbackModels and thinking do not mix here: drop thinking for a fallback step, or document it.',
        );
      }
      throw error;
    }
    expect(busy.refused() > 0, `The fake 529 was never sent: ${ANTHROPIC_MODEL} was not asked in step 2.`);
    report.note(`${ANTHROPIC_FALLBACK_MODEL} accepted the continuation without ${ANTHROPIC_MODEL}'s thinking.`);
  },
);

add(
  'gemini',
  ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  `fallback from a busy model (${BUSY_GEMINI_MODEL} → ${GEMINI_MODEL})`,
  async report => {
    const busy = busyFetch((_body, url) => url.includes(`/models/${BUSY_GEMINI_MODEL}:`), 503, {
      error: { code: 503, message: 'The model is overloaded (simulated by live-smoke).', status: 'UNAVAILABLE' },
    });
    const model = () => gemini(BUSY_GEMINI_MODEL, { fallbackModels: [GEMINI_MODEL], fetch: busy.fetch });
    await roundTrip(report, {
      model: model(),
      secondModel: model(),
      firstFrom: GEMINI_MODEL,
      secondFrom: GEMINI_MODEL,
    });
    expect(busy.refused() > 0, `The fake 503 was never sent: ${BUSY_GEMINI_MODEL} was not asked.`);
  },
);

// ─── Steps ──────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Step 1: the prompt, expecting a get_time call. Step 2: the answer and the call's result, expecting text. The
 * assistant message keeps the finish providerData, as the session does, unless `continueWith` changes it.
 */
async function roundTrip(
  report,
  { model, secondModel = model, continueWith = message => message, firstFrom, secondFrom },
) {
  const user = { role: 'user', parts: [{ type: 'text', text: PROMPT }] };
  const first = await step(report, 1, model, [user], firstFrom);
  const calls = first.message.parts.filter(part => part.type === 'tool-call');
  expect(calls.length > 0, `Step 1 made no tool call (${first.stopReason}): ${quote(textOf(first.message))}`, 1);
  expect(
    calls.every(call => call.name === 'get_time'),
    `Step 1 called ${calls.map(call => call.name).join(', ')}.`,
    1,
  );
  expect(first.stopReason === 'tool-calls', `Step 1 finished with "${first.stopReason}", not "tool-calls".`, 1);
  if (calls.length > 1) {
    report.note(`step 1 made ${calls.length} calls; each gets the same result`);
  }

  const assistant = continueWith(first.message);
  const results = assistant.parts
    .filter(part => part.type === 'tool-call')
    .map(call => ({ type: 'tool-result', toolCallId: call.id, name: call.name, output: TIME_RESULT }));
  const tool = { role: 'tool', parts: results };
  const second = await step(report, 2, secondModel, [user, assistant, tool], secondFrom);
  const text = textOf(second.message);
  expect(second.stopReason === 'end', `Step 2 finished with "${second.stopReason}", not "end": ${quote(text)}`, 2);
  expect(text.trim(), 'Step 2 answered without text.', 2);
  report.note(`answer: ${quote(text)}`);
  if (!text.includes('12')) {
    report.note('the answer does not mention the time the tool returned');
  }
  return { first, second };
}

/**
 * Sends one model step through the handler, as createHttpTransport() would, and reads the NDJSON answer. With
 * `answerFrom`, the step must have moved on to that fallback model.
 */
async function step(report, number, model, messages, answerFrom, tools = TOOLS) {
  const usage = [];
  const retries = [];
  const errors = [];
  const chat = createChatHandler({
    model,
    // Failures should say what the provider said.
    exposeProviderErrors: true,
    onUsage: entry => usage.push(entry),
    onRetry: retry => {
      retries.push(retry);
      report.note(`step ${number} ${describeRetry(retry)}`);
    },
    onError: error => errors.push(error),
  });
  const signal = AbortSignal.timeout(STEP_TIMEOUT_MS);
  const fail = (message, rejected = false) => {
    const causes = errors.flatMap(error => describeError(error, message));
    return new SmokeFailure(
      signal.aborted
        ? `Step ${number} took longer than ${STEP_TIMEOUT_MS / 1000} s.`
        : [`Step ${number}: ${message}`, ...causes].join('\n'),
      { step: number, rejected },
    );
  };
  const body = { version: 1, messages, tools, mode: 'user' };
  const response = await chat(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'accept': 'application/x-ndjson' },
      body: JSON.stringify(body),
      signal,
    }),
  );
  const text = await response.text();
  if (!response.ok) {
    throw fail(`the handler answered ${response.status}: ${text.trim()}`, true);
  }
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('application/x-ndjson')) {
    throw fail(`the handler answered with ${type || 'no content type'}.`);
  }

  let answer;
  try {
    answer = readAnswer(text);
  } catch (error) {
    throw fail(messageOf(error), error instanceof StreamError);
  }
  for (const entry of usage) {
    report.note(`step ${number} usage: ${describeUsage(entry)}`);
  }
  if (!usage.length) {
    report.note(`step ${number}: no usage reported`);
  }
  if (answerFrom) {
    const models = usage.map(entry => entry.model);
    if (!models.includes(answerFrom)) {
      throw fail(`expected ${answerFrom} to answer, but the usage names ${models.join(', ') || 'no model'}.`);
    }
    if (!retries.some(retry => retry.nextModel === answerFrom)) {
      throw fail(`no retry moved on to ${answerFrom}.`);
    }
  }
  return answer;
}

/** An `error` event: the model failed after the answer had started. */
class StreamError extends Error {}

/** Folds the stream events into the assistant message, the way the session does. */
function readAnswer(ndjson) {
  const parts = [];
  const started = new Set();
  let providerData;
  let finish;
  for (const line of ndjson.split('\n')) {
    if (!line.trim()) {
      continue; // A heartbeat.
    }
    const event = JSON.parse(line);
    if (finish) {
      throw new Error(`an event came after finish: ${line}`);
    }
    switch (event.type) {
      case 'text-delta': {
        const last = parts[parts.length - 1];
        if (last?.type === 'text') {
          last.text += event.text;
        } else {
          parts.push({ type: 'text', text: event.text });
        }
        break;
      }
      case 'tool-call-start':
        started.add(event.id);
        break;
      case 'part':
        parts.push(event.part);
        if (event.part.type === 'tool-call') {
          started.delete(event.part.id);
        }
        break;
      case 'message':
        parts.splice(0, parts.length, ...event.message.parts);
        providerData = event.message.providerData;
        break;
      case 'error':
        throw new StreamError(`the stream ended with an error: ${event.message}`);
      case 'finish':
        finish = event;
        if (event.providerData) {
          providerData = { ...providerData, ...event.providerData };
        }
        break;
    }
  }
  if (!finish) {
    throw new Error('the stream ended without a finish event.');
  }
  if (started.size) {
    throw new Error(`calls were started but never completed with a part: ${[...started].join(', ')}`);
  }
  return {
    message: { role: 'assistant', parts, ...(providerData ? { providerData } : {}) },
    stopReason: finish.stopReason,
  };
}

/**
 * A fetch that answers `status` with `body` to the requests `matches` picks (by JSON body or URL), and passes the
 * others on to the real fetch.
 */
function busyFetch(matches, status, body) {
  let refused = 0;
  return {
    refused: () => refused,
    fetch: async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      let json;
      try {
        json = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      } catch {
        json = undefined;
      }
      if (matches(json, url)) {
        refused++;
        return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
      }
      return globalThis.fetch(input, init);
    },
  };
}

// ─── Output ─────────────────────────────────────────────────────────────────────────────────────────────────────

function textOf(message) {
  return message.parts
    .filter(part => part.type === 'text')
    .map(part => part.text)
    .join('');
}

function thinkingBlocks(blocks) {
  return Array.isArray(blocks)
    ? blocks.filter(block => block?.type === 'thinking' || block?.type === 'redacted_thinking').length
    : 0;
}

function describeUsage(usage) {
  const cached = usage.cachedInputTokens !== undefined ? ` (${usage.cachedInputTokens} cached)` : '';
  return `${usage.model}: ${usage.inputTokens} in${cached}, ${usage.outputTokens} out`;
}

function describeRetry(retry) {
  const status = retry.status ? ` ${retry.status}` : '';
  const next = retry.nextModel ? `moved on to ${retry.nextModel}` : `retry in ${retry.retryInMs} ms`;
  return `${retry.model} ${retry.reason}${status}: ${next}`;
}

function quote(text) {
  const line = text.replace(/\s+/g, ' ').trim();
  return JSON.stringify(line.length > 160 ? `${line.slice(0, 160)}…` : line);
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

/** What onError got, for a failure's message: the provider's detail and the cause, unless the message has them. */
function describeError(error, shown) {
  const lines = [];
  for (const text of [error?.detail || messageOf(error), error?.cause && `cause: ${messageOf(error.cause)}`]) {
    if (typeof text === 'string' && text && !shown.includes(text) && !lines.includes(text)) {
      lines.push(text);
    }
  }
  return lines.map(line => `onError: ${line}`);
}

// ─── Run ────────────────────────────────────────────────────────────────────────────────────────────────────────

const only = new Set(process.argv.slice(2));
const counts = { pass: 0, fail: 0, skip: 0 };
const order = ['anthropic', 'openai', 'gemini'];
cases.sort((a, b) => order.indexOf(a.provider) - order.indexOf(b.provider));

for (const smokeCase of cases) {
  if (only.size && !only.has(smokeCase.provider)) {
    continue;
  }
  const label = `${smokeCase.provider.padEnd(9)} ${smokeCase.name}`;
  if (!smokeCase.envKeys.some(name => process.env[name])) {
    counts.skip++;
    console.log(`SKIP  ${label}: ${smokeCase.envKeys.join(' or ')} is not set`);
    continue;
  }
  const notes = [];
  const started = Date.now();
  try {
    await smokeCase.run({ note: text => notes.push(text) });
    counts.pass++;
    console.log(`PASS  ${label} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  } catch (error) {
    counts.fail++;
    console.log(`FAIL  ${label} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
    for (const line of messageOf(error).split('\n')) {
      notes.push(`✗ ${line}`);
    }
    if (!(error instanceof SmokeFailure) && error instanceof Error && error.stack) {
      notes.push(error.stack);
    }
  }
  for (const note of notes) {
    console.log(`        ${note}`);
  }
}

console.log(`\n${counts.pass} passed, ${counts.fail} failed, ${counts.skip} skipped`);
if (counts.fail) {
  process.exitCode = 1;
} else if (!counts.pass) {
  console.log('Nothing ran: set ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY.');
  process.exitCode = 1;
}
