/*
 * Fails to compile when the protocol types copied into src/protocol.ts drift from @upmade/core's. Run by `npm test`
 * (tsc -p tsconfig.compat.json). Requests go from core to the server; answers from the server to core.
 *
 * Compiled with core's settings (strictNullChecks off, because core doesn't compile with it), so a field turning
 * nullable is not caught. Added, removed and retyped fields are, optional ones included: the key sets must match and
 * so must the `Required<>` forms.
 */
import type * as Core from '../../core/src/interfaces/chat-session.interface';
import type * as Server from '../src/protocol';

type Assert<T extends true> = T;
type Extends<A, B> = [A] extends [B] ? true : false;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
/** Same field names, and the same types once every field is required. */
type Matches<A, B> = Same<keyof A, keyof B> extends true ? Same<Required<A>, Required<B>> : false;
type EventOf<E, T> = Extract<E, { type: T }>;
type EventMatches<T extends Core.UpmadeChatStreamEvent['type']> = Matches<
  EventOf<Core.UpmadeChatStreamEvent, T>,
  EventOf<Server.UpmadeChatStreamEvent, T>
>;

export type ProtocolChecks = [
  Assert<Same<typeof Core.UPMADE_CHAT_PROTOCOL_VERSION, typeof Server.UPMADE_CHAT_PROTOCOL_VERSION>>,
  // What the browser sends, the server accepts.
  Assert<Extends<Core.UpmadeChatRequest, Server.UpmadeChatRequest>>,
  Assert<Extends<Core.UpmadeChatMessage, Server.UpmadeChatMessage>>,
  Assert<Extends<Core.UpmadeChatPart, Server.UpmadeChatPart>>,
  // What the server answers, the browser reads.
  Assert<Extends<Server.UpmadeChatStreamEvent, Core.UpmadeChatStreamEvent>>,
  Assert<Extends<Server.UpmadeChatResponse, Core.UpmadeChatResponse>>,
  Assert<Extends<Server.UpmadeChatMessage, Core.UpmadeChatMessage>>,
  // The same unions.
  Assert<Same<Server.UpmadeChatStopReason, Core.UpmadeChatStopReason>>,
  Assert<Same<Server.UpmadeChatPart['type'], Core.UpmadeChatPart['type']>>,
  Assert<Same<Server.UpmadeChatStreamEvent['type'], Core.UpmadeChatStreamEvent['type']>>,
  Assert<Same<Server.UpmadeChatMessage['role'], Core.UpmadeChatMessage['role']>>,
  Assert<Same<Server.UpmadeChatRequest['mode'], Core.UpmadeChatRequest['mode']>>,
  // The same fields, optional ones included.
  Assert<Matches<Core.UpmadeChatTextPart, Server.UpmadeChatTextPart>>,
  Assert<Matches<Core.UpmadeChatImagePart, Server.UpmadeChatImagePart>>,
  Assert<Matches<Core.UpmadeChatToolCallPart, Server.UpmadeChatToolCallPart>>,
  Assert<Matches<Core.UpmadeChatToolResultPart, Server.UpmadeChatToolResultPart>>,
  Assert<Same<keyof Core.UpmadeChatMessage, keyof Server.UpmadeChatMessage>>,
  Assert<Same<keyof Core.UpmadeChatRequest, keyof Server.UpmadeChatRequest>>,
  Assert<Same<keyof Core.UpmadeChatResponse, keyof Server.UpmadeChatResponse>>,
  // The server's inputSchema is wider (any JSON Schema object), so only the field names are compared.
  Assert<Same<keyof Core.UpmadeChatToolDefinition, keyof Server.UpmadeChatToolDefinition>>,
  Assert<Same<Required<Core.UpmadeChatResponse>['stopReason'], Required<Server.UpmadeChatResponse>['stopReason']>>,
  Assert<Same<Required<Core.UpmadeChatRequest>['context'], Required<Server.UpmadeChatRequest>['context']>>,
  Assert<Same<Required<Core.UpmadeChatRequest>['system'], Required<Server.UpmadeChatRequest>['system']>>,
  Assert<EventMatches<'text-delta'>>,
  Assert<EventMatches<'tool-call-start'>>,
  Assert<EventMatches<'tool-call-delta'>>,
  Assert<Same<keyof EventOf<Core.UpmadeChatStreamEvent, 'part'>, keyof EventOf<Server.UpmadeChatStreamEvent, 'part'>>>,
  Assert<
    Same<keyof EventOf<Core.UpmadeChatStreamEvent, 'message'>, keyof EventOf<Server.UpmadeChatStreamEvent, 'message'>>
  >,
  Assert<EventMatches<'finish'>>,
  Assert<EventMatches<'error'>>,
];
