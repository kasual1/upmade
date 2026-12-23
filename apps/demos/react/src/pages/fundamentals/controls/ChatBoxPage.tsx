import { useState } from "react";
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from "@upmade/react-editor";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { createSeedObjects } from "../../../const/seed-objects";
import { answerDemoPrompt, SUGGESTED_PROMPT } from "../../advanced/ai-integration/chat-script";
import { editorStyle, hostStyle, toolbarStyle } from "../../shared/demo-shared";

const THEMES = [reactThemeLight, reactThemeDark];

export function ChatBoxPage() {
  const [isChatBoxVisible, setIsChatBoxVisible] = useState(true);
  const [workspaces] = useState(() => [new UpmadeWorkspace({ objects: createSeedObjects() })]);
  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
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
      <div style={toolbarStyle}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "#333", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={isChatBoxVisible}
            onChange={(event) => setIsChatBoxVisible(event.currentTarget.checked)}
          />
          <span>Chat box</span>
        </label>
      </div>
      <UpmadeEditor
        editorId="chat-box"
        theme="light"
        themes={THEMES}
        workspaces={workspaces}
        isChatBoxVisible={isChatBoxVisible}
        chatSession={session}
        chatBoxValue={SUGGESTED_PROMPT}
        style={editorStyle}
      />
    </div>
  );
}
