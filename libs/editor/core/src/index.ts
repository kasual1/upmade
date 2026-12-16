/**
 * Entry point for the Upmade editor component package.
 *
 * Components are consumed through the generated custom elements or framework
 * wrappers. Engine classes and types remain available from @upmade/engine, which
 * re-exports @upmade/core. What belongs to the editor's own UI, such as its chat
 * box, is exported from here.
 */

export type * from './components';
export * from './utils/chat';
// The generated components.d.ts also re-exports the chat types its components use; naming them here settles which
// export wins, as two `export *` of the same name are ambiguous to TypeScript.
export type {
  UpmadeChatBoxAgent,
  UpmadeChatBoxAgentItem,
  UpmadeChatBoxAgentMentionItem,
  UpmadeChatBoxAgentMentionSelectEvent,
  UpmadeChatChipsChangeEvent,
  UpmadeChatContextConfig,
} from './utils/chat';

export type HTMLUpmadeEditorElement = HTMLElementTagNameMap['upmade-editor'];
