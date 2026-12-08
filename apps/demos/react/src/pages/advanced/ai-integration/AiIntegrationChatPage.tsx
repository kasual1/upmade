import { useState } from "react";
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from "@upmade/react-editor";
import { reactThemeLight } from "../../../const/react-theme-light";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { answerDemoPrompt, SUGGESTED_PROMPT } from "./chat-script";

const USER = { id: "demo-user", name: "Demo User" };

export function AiIntegrationChatPage() {
  const [workspaces] = useState(() => [new UpmadeWorkspace()]);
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
    <div style={{ display: "flex", flexDirection: "column", height: "100%", fontFamily: "sans-serif" }}>
      <UpmadeEditor
        editorId="ai-integration-chat"
        theme="light"
        themes={[reactThemeLight, reactThemeDark]}
        workspaces={workspaces}
        user={USER}
        isChatBoxVisible={true}
        chatSession={session}
        chatBoxValue={SUGGESTED_PROMPT}
        isMoreMenuVisible={false}
        isWorkspaceManagerVisible={false}
        style={{ flex: 1, minHeight: 0 }}
      />
    </div>
  );
}
