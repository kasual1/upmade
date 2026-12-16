# @upmade/server

The server side of Upmade's chat box.

In the browser, the editor's chat box runs an `UpmadeChatSession`. With `createHttpTransport('/api/chat')`, the session posts each model step to your server in the Upmade chat format. This package answers those requests: it converts them to Anthropic, OpenAI or Gemini on your server, with your API key, and streams the model's answer back.

It has no dependencies and only uses Web APIs (`fetch`, `Request`, `Response`, streams). It runs on Node 22 and later, Bun, Deno, Cloudflare Workers and Vercel.

**Docs:** [Agents: Your Server](https://upmade.io/docs/react/advanced/agents/#your-server)

## Installation

```bash
npm install @upmade/server
```

## Quick Start

Create the handler once, at module level, and mount it on the route your transport posts to.

```ts
import { anthropic, createChatHandler } from '@upmade/server';

const chat = createChatHandler({
  model: anthropic('claude-opus-5-5'), // reads ANTHROPIC_API_KEY
  system: 'Keep answers short.', // added after the instructions the app sends
});
```

The handler takes a Web `Request` and returns a `Response`. For Node's request and response, use `chat.node(req, res)`.

### Next.js (App Router)

```ts
// app/api/chat/route.ts
import { anthropic, createChatHandler } from '@upmade/server';
import { getUser } from '@/lib/auth'; // your own auth

const chat = createChatHandler<{ userId: string }>({
  model: anthropic('claude-opus-5-5'),
});

export async function POST(request: Request) {
  const user = await getUser(request);
  if (!user) {
    return Response.json({ error: { message: 'Sign in to chat.' } }, { status: 401 });
  }
  return chat(request, { userId: user.id });
}
```

The second argument is the handler's context: what you know about the caller. It goes to your hooks (see [Context and Security](#context-and-security)). On Vercel, a function stops after its maximum duration; raise `maxDuration` if answers can take longer.

### Hono, Bun, Deno, Cloudflare Workers

The handler is a Web handler, so it plugs into any server that has `Request` and `Response`.

```ts
// Hono
app.post('/api/chat', c => chat(c.req.raw));
```

```ts
// Bun
Bun.serve({
  // Bun closes connections that are quiet for 10 s by default. The handler can wait up to 25 s for the model's
  // first event, and sends a blank line every 15 s after that.
  idleTimeout: 60,
  fetch(request) {
    const { pathname } = new URL(request.url);
    return pathname === '/api/chat' ? chat(request) : new Response('Not found', { status: 404 });
  },
});
```

```ts
// Deno: deno run --allow-net --allow-env server.ts
Deno.serve(request => chat(request));
```

On Cloudflare Workers, secrets are bindings, not environment variables. Pass the key with `apiKey`. Creating a handler is cheap, so it can be made per request:

```ts
// Cloudflare Workers
import { createChatHandler, gemini } from '@upmade/server';

export default {
  fetch(request: Request, env: { GEMINI_API_KEY: string }) {
    const chat = createChatHandler({ model: gemini('gemini-3-flash-preview', { apiKey: env.GEMINI_API_KEY }) });
    return chat(request);
  },
};
```

### Express

```ts
import express from 'express';
import { createChatHandler, openai } from '@upmade/server';

const chat = createChatHandler<{ userId: string }>({ model: openai('gpt-5.5') });
const app = express();

// Images and long conversations are larger than express.json()'s default limit of 100 kB.
app.post('/api/chat', express.json({ limit: '10mb' }), async (req, res) => {
  const userId = await userIdOf(req); // your own auth
  await chat.node(req, res, { userId });
});
```

`node()` takes the body that a body parser already read from `req.body`. Without a body parser, it reads the body itself, up to `limits.maxBodyBytes`. A parsed body is held to `limits.maxBodyBytes` too, so set your body parser's limit at least as high. It never rejects: failures are answered with a status.

Requests must be sent as JSON (`Content-Type: application/json`, which `createHttpTransport()` sends); others get 415. That also keeps other sites from posting to your endpoint with a plain form or `text/plain` request, which browsers send without asking your server first.

### NestJS

```ts
import { Controller, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { createChatHandler, gemini } from '@upmade/server';

@Controller('chat')
export class ChatController {
  private readonly chat = createChatHandler<{ userId?: string }>({
    model: gemini('gemini-3-flash-preview'),
  });

  @Post()
  async post(@Req() req: Request, @Res() res: Response): Promise<void> {
    // @Res() leaves the response to the handler, which streams it.
    await this.chat.node(req, res, { userId: await userIdOf(req) });
  }
}
```

```ts
// main.ts
const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.useBodyParser('json', { limit: '10mb' });
```

With Nest's Fastify adapter, do as in the Fastify example below.

### Fastify

Fastify has already read the body, so pass it with `body`. `reply.hijack()` tells Fastify that the handler writes the response itself. Fastify then no longer sends the headers set on `reply`, e.g. by `@fastify/cors`, so copy them to `reply.raw` first.

```ts
import Fastify from 'fastify';
import { createChatHandler, gemini } from '@upmade/server';

const chat = createChatHandler({ model: gemini('gemini-3-flash-preview') });
const app = Fastify({ bodyLimit: 10 * 1024 * 1024 });

app.post('/api/chat', async (request, reply) => {
  for (const [name, value] of Object.entries(reply.getHeaders())) {
    if (value !== undefined) {
      reply.raw.setHeader(name, value);
    }
  }
  reply.hijack();
  await chat.node(request.raw, reply.raw, undefined, { body: request.body });
});
```

With a context, pass it instead of `undefined`.

### node:http

```ts
import { createServer } from 'node:http';
import { anthropic, createChatHandler } from '@upmade/server';

const chat = createChatHandler({ model: anthropic('claude-opus-5-5') });

createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api/chat') {
    void chat.node(req, res);
    return;
  }
  res.writeHead(404).end();
}).listen(3000);
```

## The Client

Nothing changes in the browser. The session posts to your endpoint with `createHttpTransport()`:

```ts
import { createHttpTransport, UpmadeChatSession } from '@upmade/react-editor'; // or @upmade/angular-editor, @upmade/vue-editor

const session = new UpmadeChatSession({
  transport: createHttpTransport('/api/chat'),
  system: 'You help the user with their whiteboard. Keep answers short.',
});
```

Cookies of the same origin are sent by default. To send a token, pass `headers`, e.g. `createHttpTransport({ url: '/api/chat', headers: async () => ({ Authorization: `Bearer ${await getToken()}` }) })`.

## Providers

Each provider has its own adapter. Each adapter takes the model name, which is required, and [options](#model-options).

| Adapter | Key | API | Model-bound data it keeps |
|---|---|---|---|
| `anthropic(model)` | `ANTHROPIC_API_KEY` | Claude Messages API | Claude's content blocks of each answer, thinking and signatures included (on `finish`). The thinking before each tool call (on the tool-call part), so that an answer the user stopped can go back with it. |
| `openai(model)` | `OPENAI_API_KEY` | OpenAI Chat Completions, or a compatible server with `baseURL` | None. |
| `gemini(model)` | `GEMINI_API_KEY`, else `GOOGLE_API_KEY` | Gemini API (Google AI Studio) | Gemini's parts of each answer, thought signatures included (on `finish`). Each call's thought signature (on the tool-call part). |

The adapter stores this data in `providerData`, e.g. `{ anthropic: { content, model } }`. The session keeps it and sends it back unchanged with the next step. It records the model that wrote it and only goes back to that model; another model, e.g. a fallback model, gets the plain text and tool calls. It comes back from the browser, so only known fields pass:

- Claude blocks: `text`, `thinking`, `redacted_thinking`, `tool_use`.
- Gemini parts: `text`, `thought`, `thoughtSignature`, `functionCall`, `functionResponse`.

Images go to the model when they are PNG, JPEG, WebP or GIF, as data or an `http(s)` URL. Other media are left out. Image URLs come from the browser, and the provider downloads them, so:

- Gemini gets image URLs as text, so that Google doesn't fetch URLs a client names.
- With a `baseURL`, `anthropic()` and `openai()` send image URLs as text too: a gateway or a self-hosted server would download them from inside your network.
- On a public endpoint, set `limits.allowImageUrls: false`, so that images must be sent as data.

The key comes from the `apiKey` option, else from the environment variable, read with each request. Without a key, the handler answers 503 with "The chat is not set up on this server (ANTHROPIC_API_KEY is missing)." When `apiKey` is given but empty, e.g. `apiKey: process.env.OPENROUTER_API_KEY` with the variable unset, the handler answers 503 too, and doesn't fall back to the provider's environment variable: that key isn't meant for your `baseURL`.

What each adapter sends:

- **`anthropic()`**: `anthropic-version: 2026-10-21`, `max_tokens: 32000`, top-level `cache_control: { type: 'ephemeral' }` (each step sends the whole conversation again, so the part sent before is cached), and `eager_input_streaming` on the tools (the app sees each tool call while Claude writes it). Thinking and effort are the model's defaults. On this API version, Claude rejects `temperature`, `top_p` and `top_k`.
- **`openai()`**: the system prompt as a `developer` message on api.openai.com, and as a `system` message with another `baseURL`. `maxTokens` as `max_completion_tokens`. `stream_options: { include_usage: true }`, so that the usage arrives.
- **`gemini()`**: `maxTokens` as `generationConfig.maxOutputTokens`. A `generationConfig` in `params` is merged with it. A model turn that Gemini didn't write in one piece (stopped, or written by another model) gets Gemini's placeholder signature, which skips the signature check.

### Model Options

| Option | Default | Description |
|---|---|---|
| `apiKey` | The provider's environment variable | The API key. Needed where there is no `process.env`, e.g. Cloudflare Workers. When given, the environment variable isn't read, even if `apiKey` is empty. |
| `fallbackModels` | None | Models tried in turn when the model before is busy. See [Fallback Models](#fallback-models). |
| `maxTokens` | Claude: 32 000. Others: the provider's default. | The most tokens the model may write in one step. |
| `params` | None | Extra fields of the provider's request body, e.g. `{ reasoning_effort: 'low' }` for OpenAI. |
| `baseURL` | The provider's API | Another endpoint: a gateway, a proxy or an OpenAI-compatible server. Image URLs then go to the model as text. |
| `headers` | None | Extra request headers. They win over the adapter's own, e.g. `anthropic-version`, whatever their letter case. |
| `fetch` | The global `fetch`, looked up with each request | A `fetch` to call the provider with, e.g. for a proxy or logging. |

### Claude: Thinking, Effort and Beta Headers

Turn on adaptive thinking, and set the effort, with `params`:

```ts
const model = anthropic('claude-opus-5-5', {
  params: {
    thinking: { type: 'adaptive' },
    output_config: { effort: 'high' },
  },
});
```

Beta features need their header. For example, with block binding, Claude drops thinking blocks that no longer match the conversation instead of failing:

```ts
const model = anthropic('claude-opus-5-5', {
  headers: { 'anthropic-beta': 'thinking-binding-controls-2026-08-01' },
  params: {
    thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
  },
});
```

### OpenAI-Compatible Servers

`openai()` with a `baseURL` talks to any server that speaks the Chat Completions API. Include the version path in the URL. Servers that don't check keys still need one: pass any text.

```ts
// OpenRouter
openai('qwen/qwen3-coder', { baseURL: 'https://openrouter.ai/api/v1', apiKey: process.env.OPENROUTER_API_KEY });

// Ollama
openai('qwen3', { baseURL: 'http://localhost:11434/v1', apiKey: 'ollama' });

// vLLM
openai('Qwen/Qwen3-8B', { baseURL: 'http://localhost:8000/v1', apiKey: 'vllm' });

// LiteLLM proxy
openai('my-model', { baseURL: 'http://localhost:4000/v1', apiKey: process.env.LITELLM_API_KEY });
```

The model must support tool calls. Some servers don't know `max_completion_tokens`; set their limit with `params`, e.g. `{ max_tokens: 8192 }`. Some don't report usage, so `onUsage` isn't called.

### Fallback Models

Free tiers are often busy. List models to try in turn:

```ts
const model = gemini('gemini-3-flash-preview', {
  fallbackModels: ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest'],
});
```

The next model takes over when the model before:

- answers 429, 503 or 529,
- doesn't start answering within 20 s,
- reports an overload or a rate limit in its stream before the answer began (e.g. Claude's `overloaded_error`).

A busy model is tried a second time before the next one takes over. The second try waits for the provider's `Retry-After` (or Google's `retryDelay`), else 1.5 s, at most 10 s. A model isn't tried a second time when the provider sends `x-should-retry: false`, when Google's daily quota is used up, or when it didn't start answering in time. When the last model is busy too, the user gets 429 or 503.

Other 5xx errors are tried a second time the same way, and connection errors after 1 s; then the request ends with 502. Other provider errors (e.g. 400 or 401) end it with 502 right away: a bad key or a bad request is the server's problem, not the user's.

Once the answer has started streaming, no other model takes over: an error then ends the answer.

Model-bound data only goes back to the model that wrote it. When a fallback model continues a tool loop that another model began, it gets the earlier answers without their thinking.

## Handler Options

`createChatHandler<C>(options)`. `C` is the type of your context, e.g. `{ userId: string }`. Without it, the context is optional.

| Option | Default | Description |
|---|---|---|
| `model` | Required | `anthropic(…)`, `openai(…)`, `gemini(…)` or your own [model](#custom-models). |
| `system` | None | Your server's instructions, added after the ones the app sends (`request.system`), separated by a blank line. |
| `limits.maxBodyBytes` | 10 MB | The largest body. Larger ones get 413. Also checked when a body parser already read the body, so set its limit at least as high. Provider data repeats each tool input once more, so a long tool loop with large inputs takes about twice their size. |
| `limits.maxMessages` | 400 | The most messages in one request. |
| `limits.maxTools` | 100 | The most tools in one request. |
| `limits.allowImageUrls` | `true` | With `false`, images must be sent as data, not URLs. Turn it off for public endpoints. |
| `stream.commitAfterMs` | 25 000 | How long to wait for the model's first event before answering 200 anyway. Keep it below your proxy's or host's limit for the first byte (nginx: 60 s by default, Heroku: 30 s). |
| `stream.heartbeatMs` | 15 000 | While the model is quiet, a blank line is sent this often, so that proxies keep the connection open. `0` turns it off. |
| `exposeProviderErrors` | `false` | Shows users the provider's own error messages instead of generic ones. They can contain account or quota details. |
| `onRequest(request, context)` | None | Called with each valid request before the model is. Throw an `UpmadeChatError` to refuse it. Return a request to use it instead. |
| `onUsage(usage, context)` | None | Called once per model step with the tokens it used. Refused, blocked and stopped steps report what the provider counted until then. |
| `onRetry(retry, context)` | None | Called when a provider call is tried again, or a fallback model takes over. |
| `onError(error, context)` | None | Called with errors that end a request after it reached the model: provider errors, broken answers, and errors of your hooks. Not called for refusals from `onRequest`, invalid requests or clients that went away. |

Errors thrown by `onUsage`, `onRetry` and `onError` never break the answer; those of `onUsage` and `onRetry` go to `onError`.

`onUsage` gets an `UpmadeChatUsage`:

| Field | Description |
|---|---|
| `provider` | e.g. `'anthropic'`. |
| `model` | The model that answered, which can be a fallback model. |
| `inputTokens` | All input tokens, cached ones included. |
| `outputTokens` | Output tokens, reasoning included. |
| `cachedInputTokens` | The part of `inputTokens` read from the provider's cache, when the provider reports it. |

`onRetry` gets an `UpmadeChatRetry`: the `provider`, the `model` that failed, the `reason` (`'busy'`, `'timeout'`, `'network'` or `'server-error'`), the provider's `status` and `message` when there is one, and `retryInMs` (the same model is tried again) or `nextModel` (the next fallback model is tried).

## Context and Security

Your endpoint spends your model account. Treat it like any other endpoint that costs money.

There are two kinds of context:

- **The handler's context** is yours, and you can trust it. Pass what you know about the caller, e.g. the user ID from your session cookie: `chat(request, { userId })` or `chat.node(req, res, { userId })`. Every hook gets it.
- **`request.context`** comes from the browser (the session's `context` option). Anyone can change it. Use it for app data, like a document ID, but check that the caller may use that document.

Check sign-in before you call the handler, or in `onRequest`. `onRequest` runs after the request is validated, so invalid requests don't use up a step. Use it for checks you couldn't do before, rate limits, budgets and tool allow-lists. Throw an `UpmadeChatError` to refuse the request: the user sees its message, and `retryAfter` (in seconds) is sent as the `Retry-After` header and in the body.

```ts
import { anthropic, createChatHandler, UpmadeChatError } from '@upmade/server';

// Tools this server doesn't offer, e.g. widgets of model-written HTML and JavaScript.
const withheld = new Set(['create_iframe']);

const chat = createChatHandler<{ userId: string }>({
  model: anthropic('claude-opus-5-5'),
  onRequest(request, { userId }) {
    const wait = limiter.take(userId); // your rate limiter: seconds to wait, or undefined
    if (wait !== undefined) {
      throw new UpmadeChatError('You have used up the chat for now. Try again later.', 429, { retryAfter: wait });
    }
    // A changed request goes to the model instead, e.g. with fewer tools or other instructions.
    return { ...request, tools: request.tools.filter(tool => !withheld.has(tool.name)) };
  },
});
```

To accept only known tools instead, list every tool your sessions send: which canvas tools those are depends on the session's options (e.g. `canvasTools: { iframes: true }`, or working as an agent), so log `request.tools.map(tool => tool.name)` for each kind of session first.

Use `onUsage` to count tokens against a budget. Refused, blocked and stopped steps report what the provider counted until then. It may not be called: a step that fails or is stopped before the provider's first count reports nothing, and some providers (some OpenAI-compatible servers) don't report usage. To keep a budget anyway, reserve an estimate in `onRequest`, and settle the difference in `onUsage`. Each step sends the whole conversation again, so scale the estimate with the request's size:

```ts
import { createChatHandler, gemini, type UpmadeChatRequest } from '@upmade/server';

const OUTPUT_ESTIMATE = 4_000;

/** About 4 bytes of JSON per input token, plus what the model may write. */
function estimate(request: UpmadeChatRequest): number {
  return Math.ceil(JSON.stringify(request).length / 4) + OUTPUT_ESTIMATE;
}

// Every hook gets the same context object, so onRequest can leave the reserved amount for onUsage.
const chat = createChatHandler<{ userId: string; reserved: number }>({
  model: gemini('gemini-3-flash-preview', { maxTokens: OUTPUT_ESTIMATE }),
  onRequest(request, context) {
    context.reserved = estimate(request);
    budget.reserve(context.userId, context.reserved); // throws an UpmadeChatError with 429 when the budget is used up
  },
  onUsage(usage, { userId, reserved }) {
    // The reserved estimate stays charged; only what goes beyond it is added.
    budget.add(userId, Math.max(0, usage.inputTokens + usage.outputTokens - reserved));
  },
});

// In your route: chat(request, { userId, reserved: 0 })
```

The estimate is a guess, and a step can cost more than it. Your provider's own spending limit is the hard cap.

Choose the model, `maxTokens` and your instructions on the server. Limit the size of a request with `limits`. Requests must be JSON (`Content-Type: application/json`): browsers send other content types from any site without asking your server first, with the user's cookies.

## Errors

Before the answer starts streaming, an error is answered with a status and a JSON body:

```json
{ "error": { "message": "The model is busy right now. Try again in a moment.", "retryAfter": 30 } }
```

`retryAfter` is only there when it is known. `createHttpTransport()` throws an `UpmadeChatHttpError` with the status, the body, and the message. The session ends the prompt with this error. The chat box doesn't show it, so show it yourself from the session's `end` event.

| Status | When | Message |
|---|---|---|
| 400 | The body isn't JSON, or the request is invalid. | e.g. "The request has no messages." |
| 400 | Objects or arrays in the request nest more than 100 levels deep. | "The request is nested too deeply." |
| 405 | The request isn't a POST (Web handler). | "Send chat requests with POST." |
| 413 | The body is larger than `limits.maxBodyBytes`. | "The request is too large." |
| 415 | The request isn't sent as JSON. | "Send chat requests as JSON (Content-Type: application/json)." |
| Yours | `onRequest` threw an `UpmadeChatError`. | Its message. |
| 422 | The model declined to answer, or blocked the prompt. | e.g. "The model declined to answer. Try asking for something else." |
| 429, 503 | Every model is busy or rate-limited. | "The model is busy right now. Try again in a moment." |
| 502 | The provider failed, or its answer broke off. | "The model is not available right now. Try again later." or "The answer broke off. Try again." |
| 502 | The model threw an error that isn't an `UpmadeChatError`. | "The model failed to answer." |
| 503 | The key is missing. | "The chat is not set up on this server (ANTHROPIC_API_KEY is missing)." |
| 503 | The `apiKey` option is given but empty. | "The chat is not set up on this server (the apiKey option is empty)." |
| 500 | `onRequest` threw an error that isn't an `UpmadeChatError`, or the handler failed. | "The server could not handle the request." |

Once the answer has started streaming, an error becomes the last line of the stream, and the session ends the prompt with an error that has its message:

```json
{"type":"error","message":"The answer broke off. Try again."}
```

Users see generic messages for provider errors, because the provider's own messages can contain account or quota details. `onError` gets the full error: an `UpmadeChatError` whose `detail` holds the provider's message (e.g. `Claude (claude-opus-5-5) answered 400: …`), and whose `cause` holds the original error when there is one. With `exposeProviderErrors: true`, users see the `detail` instead.

## Streaming

The answer is newline-delimited JSON: one [`UpmadeChatStreamEvent`](https://upmade.io/docs/react/api-reference/chat-session/#upmadechatstreamevent) per line, sent as the model writes. Tool calls stream too, so the app runs each call as soon as the model has written it.

- **Headers:** `Content-Type: application/x-ndjson; charset=utf-8`, `Cache-Control: no-cache, no-transform` and `X-Accel-Buffering: no`. They keep proxies, nginx and compression middleware from buffering the answer.
- **First event:** the handler waits for the model's first event, at most `stream.commitAfterMs`, before it answers 200. Errors before that get a proper status, e.g. 429, which clients can react to. If the model takes longer, the handler answers 200 with a blank line, and a later error goes into the stream, as does a model that ends without any event.
- **Heartbeats:** while the model is quiet, a blank line is sent every `stream.heartbeatMs`, so that proxies don't close the connection. `createHttpTransport()` skips blank lines.
- **Disconnects:** when the client goes away or the user stops the answer, the provider call is aborted. On the Web handler, that is the request's `signal` or the response body being cancelled. On `node()`, it is the response closing before the answer ended.
- **Backpressure:** events are read from the model as the client reads them. `node()` waits for `drain` when the client reads slower than the model writes.

## Custom Models

To use another provider or SDK, implement `UpmadeChatModel`. Its `stream()` answers one model step: it gets the request and yields stream events, ending with `finish`.

```ts
import { createChatHandler, UpmadeChatError, type UpmadeChatModel } from '@upmade/server';

// Calls get_time once, then answers with its result.
const scripted: UpmadeChatModel = {
  provider: 'script',
  model: 'time-1',
  async *stream(request, { signal, onUsage }) {
    if (signal.aborted) {
      return;
    }
    const last = request.messages[request.messages.length - 1];
    const result = last.parts.find(part => part.type === 'tool-result');
    if (result?.type === 'tool-result') {
      yield { type: 'text-delta', text: `It is ${JSON.parse(result.output).time}.` };
      onUsage?.({ provider: 'script', model: 'time-1', inputTokens: 0, outputTokens: 0 });
      yield { type: 'finish', stopReason: 'end' };
      return;
    }
    if (!request.tools.some(tool => tool.name === 'get_time')) {
      // Before the first event, the status of an UpmadeChatError is the answer's status.
      throw new UpmadeChatError('This chat needs the get_time tool.', 400);
    }
    yield { type: 'part', part: { type: 'tool-call', id: crypto.randomUUID(), name: 'get_time', input: {} } };
    yield { type: 'finish', stopReason: 'tool-calls' };
  },
};

const chat = createChatHandler({ model: scripted });
```

To wrap another SDK, convert `request.messages` and `request.tools` to its format, pass it `signal`, and yield `text-delta` events for text and a `part` for each complete tool call. Errors thrown before the first event are answered with their status (use `UpmadeChatError`); later ones go into the stream. Call `onUsage` once per step, before `finish`, if the SDK reports usage. The adapters in [`src/providers`](https://github.com/kasual1/upmade/tree/main/libs/server/src/providers) are complete examples.

## Servers in Other Languages

The chat box doesn't need this package: any server that speaks the protocol works. The [docs](https://upmade.io/docs/react/advanced/agents/#your-server) show an example. The contract:

- The session sends `POST` with a JSON [`UpmadeChatRequest`](https://upmade.io/docs/react/api-reference/chat-session/#upmadechatrequest): `{ version: 1, system?, messages, tools, mode, context? }`.
- Answer with `application/x-ndjson`, one `UpmadeChatStreamEvent` as JSON per line, ending with `{"type":"finish"}`. Blank lines are allowed. `text/event-stream` with one event per `data:` works too. Or answer with one JSON `UpmadeChatResponse`: `{ message, stopReason? }`.
- Close every tool call you start (`tool-call-start`) with its `part`.
- Answer errors with a status and `{ "error": { "message": "…" } }`; the user sees the message. Once the answer has started, send `{"type":"error","message":"…"}` instead.
- Attach what your provider needs back, like reasoning signatures, as `providerData` on a part, a message or `finish`. The session gives it back unchanged. Give it only to the model that wrote it, and only pass the fields you know: it comes from the browser.

`validateChatRequest(body, limits?)` checks a request's shape in JavaScript servers that don't use the handler. It returns the error message to answer with (status 400), or `undefined`.

## License

Released under the [MIT License](./LICENSE.md).
