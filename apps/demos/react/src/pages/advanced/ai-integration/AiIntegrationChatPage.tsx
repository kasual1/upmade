import { useState } from "react";
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor } from "@upmade/react-editor";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { editorStyle, hostStyle } from "../../shared/demo-shared";
import { answerDemoPrompt, SUGGESTED_PROMPT } from "./chat-script";

const THEMES = [reactThemeLight, reactThemeDark];

export function AiIntegrationChatPage() {
  // Created once: the session keeps the conversation and runs the model's tool calls on the canvas.
  const [session] = useState(
    () =>
      new UpmadeChatSession({
        transport: createScriptedTransport(answerDemoPrompt, {
          delayMs: 400,
          stream: { chunkSize: 40, chunkDelayMs: 12 },
        }),
      }),
  );

  return (
    <div style={hostStyle}>
      <UpmadeEditor
        editorId="ai-integration-chat"
        theme="light"
        themes={THEMES}
        isPanningEnabled={false}
        isZoomingEnabled={false}
        isChatBoxVisible={true}
        chatSession={session}
        chatBoxValue={SUGGESTED_PROMPT}
        style={editorStyle}
      />
    </div>
  );
}
