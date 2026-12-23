import { useEffect, useRef, useState } from "react";
import {
  createScriptedTransport,
  type HTMLUpmadeEditorElement,
  UpmadeChatSession,
  type UpmadeChatTransport,
  UpmadeEditor,
} from "@upmade/react-editor";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { editorStyle, hostStyle } from "../../shared/demo-shared";
import { answerDemoPrompt, SUGGESTED_PROMPT } from "./chat-script";

const THEMES = [reactThemeLight, reactThemeDark];

export function AiIntegrationPromptEndPage() {
  const editorRef = useRef<HTMLUpmadeEditorElement | null>(null);
  const lastPrompt = useRef("");
  const [chatBoxValue, setChatBoxValue] = useState(SUGGESTED_PROMPT);
  const [session] = useState(() => new UpmadeChatSession({ transport: createBusyTransport() }));

  useEffect(
    () =>
      session.on("end", ({ status }) => {
        if (status === "error") {
          void editorRef.current?.triggerNotification({ type: "error", message: "The server is busy. Please send your prompt again." });
          // Sending cleared the chat box: put the prompt back, so it can be sent again.
          setChatBoxValue(lastPrompt.current);
        }
      }),
    [session],
  );

  function rememberPrompt(event: CustomEvent<string>) {
    lastPrompt.current = event.detail;
    setChatBoxValue("");
  }

  return (
    <div style={hostStyle}>
      <UpmadeEditor
        ref={editorRef}
        editorId="ai-integration-prompt-end"
        theme="light"
        themes={THEMES}
        isPanningEnabled={false}
        isZoomingEnabled={false}
        isChatBoxVisible={true}
        chatSession={session}
        chatBoxValue={chatBoxValue}
        onChatSubmit={rememberPrompt}
        style={editorStyle}
      />
    </div>
  );
}

/**
 * Stands in for a server that is busy at first: the first request fails, the ones after it are answered from a script.
 * In your app, use createHttpTransport('/api/chat'), which throws when your server answers with an error.
 */
function createBusyTransport(): UpmadeChatTransport {
  const scripted = createScriptedTransport(answerDemoPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } });
  let isBusy = true;

  return async (request, options) => {
    if (isBusy) {
      isBusy = false;
      await new Promise(resolve => setTimeout(resolve, 1000));
      throw new Error("503 Service Unavailable");
    }
    return scripted(request, options);
  };
}
