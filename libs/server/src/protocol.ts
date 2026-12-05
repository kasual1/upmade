/*
 * Upmade's chat protocol, as the browser's `UpmadeChatSession` speaks it (`createHttpTransport()` posts an
 * `UpmadeChatRequest`, the server answers with `UpmadeChatStreamEvent`s). Copied from @upmade/core's
 * `chat-session.interface.ts`, which pulls in browser code; compat/protocol.compat.ts checks that both still match.
 */

/** Version of the chat protocol between an `UpmadeChatSession` and your server. */
export const UPMADE_CHAT_PROTOCOL_VERSION = 1;

/**
 * Provider-specific data your server attaches to a part or message, e.g. a reasoning signature or a provider
 * message ID it needs back on the next request. The session stores it and sends it back unchanged.
 */
export type UpmadeChatProviderData = Record<string, unknown>;

/** Text written by the user or the model. */
export interface UpmadeChatTextPart {
  type: 'text';
  text: string;
  providerData?: UpmadeChatProviderData;
}

/** An image, as base64 `data` or a `url`. */
export interface UpmadeChatImagePart {
  type: 'image';
  /** e.g. `'image/png'`. */
  mediaType: string;
  /** Base64 data without a `data:` prefix. */
  data?: string;
  url?: string;
  providerData?: UpmadeChatProviderData;
}

/** A tool the model wants to call. The session runs it and answers with a `tool-result`. */
export interface UpmadeChatToolCallPart {
  type: 'tool-call';
  /** Unique within the conversation; the result refers to it. */
  id: string;
  name: string;
  /** The tool's input, as an object or a JSON string. */
  input: unknown;
  providerData?: UpmadeChatProviderData;
}

/** The answer to a `tool-call`. Every tool call gets exactly one result. */
export interface UpmadeChatToolResultPart {
  type: 'tool-result';
  toolCallId: string;
  name: string;
  /** What the tool returned, usually JSON. */
  output: string;
  /** Set when the tool failed or did not run (unknown tool, stopped, interrupted). */
  isError?: boolean;
  providerData?: UpmadeChatProviderData;
}

/** A part of a chat message. */
export type UpmadeChatPart =
  UpmadeChatTextPart | UpmadeChatImagePart | UpmadeChatToolCallPart | UpmadeChatToolResultPart;

/**
 * A message of the conversation. `user` messages hold what the user sent, `assistant` messages what the model
 * answered (text and tool calls), `tool` messages the results of the tool calls of the assistant message before.
 */
export interface UpmadeChatMessage {
  role: 'user' | 'assistant' | 'tool';
  parts: UpmadeChatPart[];
  providerData?: UpmadeChatProviderData;
}

/** The JSON Schema of a tool's input: an object schema, e.g. `{ type: 'object', properties: { … } }`. */
export type UpmadeChatToolSchema = Record<string, unknown>;

/** A tool as sent to the server: what the model needs to know to call it. */
export interface UpmadeChatToolDefinition {
  name: string;
  description: string;
  inputSchema: UpmadeChatToolSchema;
}

/** What the session sends to your server for each model step. */
export interface UpmadeChatRequest {
  version: typeof UPMADE_CHAT_PROTOCOL_VERSION;
  /** Instructions for the model; your server decides how to use them (and should add its own). */
  system?: string;
  /** The whole conversation so far. */
  messages: UpmadeChatMessage[];
  tools: UpmadeChatToolDefinition[];
  /** Whether the tools act as an agent with its own cursor or as the user. */
  mode: 'agent' | 'user';
  /**
   * App data from the session's `context` option, e.g. a document or user ID. It comes from the browser, so don't
   * trust it: pass what you know about the caller as the handler's own context instead.
   */
  context?: Record<string, unknown>;
}

/** Why the model stopped. */
export type UpmadeChatStopReason = 'end' | 'tool-calls' | 'max-tokens' | 'refusal' | 'other';

/** What your server answers: the model's message. */
export interface UpmadeChatResponse {
  version?: typeof UPMADE_CHAT_PROTOCOL_VERSION;
  message: UpmadeChatMessage;
  stopReason?: UpmadeChatStopReason;
}

/**
 * An event of a streamed answer.
 * - `text-delta`: joined into text parts.
 * - `tool-call-start`, `tool-call-delta` (optional): the model began a tool call, or wrote more of its input as
 *   JSON text. They let the app follow a call while the model writes it; a call never runs from them alone.
 * - `part`: a complete part, e.g. a tool call. A tool-call part with the ID of a started call completes that call;
 *   its name and input win over the start and the deltas. The call can run right away (see `eagerToolCalls`), so
 *   a part is final: don't take it back later.
 * - `message`: replaces everything streamed so far. Complete calls it leaves out are dropped unless they already
 *   started running; calls still being written wait for their part; calls it adds run once the answer has ended.
 *   Give tool calls IDs when you send them both as parts and in a message.
 * - `finish`: ends the answer.
 * - `error`: ends the prompt with an error, like a failed request, e.g. when the model fails after your server has
 *   started to answer.
 *
 * Close every call you start with its part. When its input is not valid JSON (or was cut off), send the raw
 * text as a string `input`: the tool answers with an error the model can act on. A started call without a part
 * when the answer ends is dropped. Events without an ID, and of other types, are ignored.
 */
export type UpmadeChatStreamEvent =
  | { type: 'text-delta'; text: string }
  | {
      type: 'tool-call-start';
      /** Unique within the conversation; the call's deltas and its part repeat it. */
      id: string;
      name: string;
    }
  | {
      type: 'tool-call-delta';
      id: string;
      /** More of the input's JSON text; the deltas joined are the input as written so far. */
      inputDelta: string;
    }
  | { type: 'part'; part: UpmadeChatPart }
  | { type: 'message'; message: UpmadeChatMessage }
  | { type: 'finish'; stopReason?: UpmadeChatStopReason; providerData?: UpmadeChatProviderData }
  | { type: 'error'; message: string };
