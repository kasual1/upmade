/*
 * Fails to compile when the protocol types copied into src/protocol.ts drift from @upmade/core's. Run by `npm test`
 * (tsc -p tsconfig.compat.json). Requests go from core to the server; answers from the server to core.
 */
import type * as Core from '../../core/src/interfaces/chat-session.interface';
import type * as Server from '../src/protocol';

type Assert<T extends true> = T;
type Extends<A, B> = [A] extends [B] ? true : false;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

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
  Assert<Same<Server.UpmadeChatStopReason, Core.UpmadeChatStopReason>>,
  Assert<Same<Server.UpmadeChatPart['type'], Core.UpmadeChatPart['type']>>,
  Assert<Same<Server.UpmadeChatStreamEvent['type'], Core.UpmadeChatStreamEvent['type']>>,
  Assert<Same<Server.UpmadeChatMessage['role'], Core.UpmadeChatMessage['role']>>,
  Assert<Same<Server.UpmadeChatRequest['mode'], Core.UpmadeChatRequest['mode']>>,
];
