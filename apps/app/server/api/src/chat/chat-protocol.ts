// The chat protocol between an `UpmadeChatSession` (created with `createHttpTransport()` in the client) and this
// server. These mirror the types of `@upmade/core` (`chat-session.interface.ts`), which the API does not depend on.

export const UPMADE_CHAT_PROTOCOL_VERSION = 1;

export type ChatProviderData = Record<string, unknown>;

export type ChatPart =
  | { type: 'text'; text: string; providerData?: ChatProviderData }
  | {
      type: 'image';
      mediaType: string;
      data?: string;
      url?: string;
      providerData?: ChatProviderData;
    }
  | {
      type: 'tool-call';
      id: string;
      name: string;
      input: unknown;
      providerData?: ChatProviderData;
    }
  | {
      type: 'tool-result';
      toolCallId: string;
      name: string;
      output: string;
      isError?: boolean;
      providerData?: ChatProviderData;
    };

export interface ChatMessage {
  role: 'user' | 'assistant' | 'tool';
  parts: ChatPart[];
  providerData?: ChatProviderData;
}

export interface ChatToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ChatRequest {
  version: typeof UPMADE_CHAT_PROTOCOL_VERSION;
  system?: string;
  messages: ChatMessage[];
  tools: ChatToolDefinition[];
  mode: 'agent' | 'user';
  context?: Record<string, unknown>;
}

export type ChatStopReason =
  | 'end'
  | 'tool-calls'
  | 'max-tokens'
  | 'refusal'
  | 'other';

export type ChatStreamEvent =
  | { type: 'text-delta'; text: string }
  | { type: 'tool-call-start'; id: string; name: string }
  | { type: 'tool-call-delta'; id: string; inputDelta: string }
  | { type: 'part'; part: ChatPart }
  | { type: 'message'; message: ChatMessage }
  | {
      type: 'finish';
      stopReason?: ChatStopReason;
      providerData?: ChatProviderData;
    }
  | { type: 'error'; message: string };

const MAX_MESSAGES = 400;
const MAX_TOOLS = 100;

/** Checks the shape of a request body. Returns an error message, or `undefined` when it is a valid request. */
export function validateChatRequest(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') {
    return 'The body must be a JSON chat request.';
  }
  const request = body as Partial<ChatRequest>;
  if (request.version !== UPMADE_CHAT_PROTOCOL_VERSION) {
    return `Unsupported chat protocol version (expected ${UPMADE_CHAT_PROTOCOL_VERSION}).`;
  }
  if (!Array.isArray(request.messages) || !request.messages.length) {
    return 'The request has no messages.';
  }
  if (request.messages.length > MAX_MESSAGES) {
    return 'The conversation is too long. Start a new one.';
  }
  for (const message of request.messages) {
    if (
      !message ||
      !['user', 'assistant', 'tool'].includes(message.role) ||
      !Array.isArray(message.parts)
    ) {
      return 'The request has an invalid message.';
    }
  }
  if (!Array.isArray(request.tools) || request.tools.length > MAX_TOOLS) {
    return 'The request has invalid tools.';
  }
  for (const tool of request.tools) {
    if (
      !tool ||
      typeof tool.name !== 'string' ||
      typeof tool.description !== 'string' ||
      !tool.inputSchema ||
      typeof tool.inputSchema !== 'object'
    ) {
      return 'The request has an invalid tool.';
    }
  }
  if (request.system !== undefined && typeof request.system !== 'string') {
    return 'The system instructions must be text.';
  }
  return undefined;
}
