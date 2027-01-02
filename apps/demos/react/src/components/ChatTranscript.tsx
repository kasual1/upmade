import { useEffect, useRef, useSyncExternalStore } from "react";
import type { UpmadeChatMessage, UpmadeChatSession } from "@upmade/react-editor";
import "./ChatTranscript.css";

const ROLE_LABELS: Record<UpmadeChatMessage["role"], string> = { user: "You", assistant: "Model", tool: "Tools" };

/** A message as one line: its texts, and its tool calls (→) and tool results (←) by name. */
function describeMessage(message: UpmadeChatMessage): string {
  return message.parts
    .map(part => {
      if (part.type === "text") return part.text;
      if (part.type === "tool-call") return part.name === "call_widget" ? `→ ${part.name}: ${(part.input as { action: string }).action}` : `→ ${part.name}`;
      if (part.type === "tool-result") return `← ${part.name}${part.isError ? " (failed)" : ""}`;
      return `[${part.type}]`;
    })
    .join("\n");
}

/**
 * Lists the messages of a chat session in an info panel next to the editor. The chat box only takes prompts, so an app
 * shows the conversation itself: `session.messages`, read again on each `change` event.
 */
export function ChatTranscript({ session }: { session: UpmadeChatSession }) {
  const messages = useSyncExternalStore(
    onChange => session.on("change", onChange),
    () => session.messages,
  );
  const listRef = useRef<HTMLOListElement | null>(null);

  // Keeps the newest message in view.
  useEffect(() => {
    const panel = listRef.current?.parentElement;
    panel?.scrollTo({ top: panel.scrollHeight, behavior: "smooth" });
  }, [messages]);

  return (
    <ol ref={listRef} className="chat-transcript" aria-label="Conversation">
      {messages.length === 0 && <li className="empty">The conversation shows up here.</li>}
      {messages.map((message, index) => (
        <li key={index} data-role={message.role}>
          <span className="role">{ROLE_LABELS[message.role]}</span>
          <span className="text">{describeMessage(message)}</span>
        </li>
      ))}
    </ol>
  );
}
