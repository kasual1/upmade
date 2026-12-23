import { useState } from "react";
import { createScriptedTransport, UpmadeAgent, UpmadeChatSession, UpmadeEditor } from "@upmade/react-editor";
import { ChatTranscript } from "../../../components/ChatTranscript";
import { InfoPanel } from "../../../components/InfoPanel";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { contentEditorStyle, contentStyle, hostStyle } from "../../shared/demo-shared";
import { answerFlowchartPromptAndSelectAll, SUGGESTED_PROMPT } from "../ai-integration/canvas-tools-script";

const THEMES = [reactThemeLight, reactThemeDark];

export function AgentsAssistantPage() {
  const [session] = useState(
    () =>
      new UpmadeChatSession({
        agent: new UpmadeAgent({ id: "assistant", name: "Assistant", color: "#7C3AED" }),
        transport: createScriptedTransport(answerFlowchartPromptAndSelectAll, {
          delayMs: 400,
          stream: { chunkSize: 40, chunkDelayMs: 12 },
        }),
      }),
  );
  const [boundSession, setBoundSession] = useState<UpmadeChatSession>();

  return (
    <div style={hostStyle}>
      <div style={contentStyle}>
        <UpmadeEditor
          editorId="agents-assistant"
          chatBoxAgentId="assistant"
          theme="light"
          themes={THEMES}
          isChatBoxVisible={true}
          chatSession={boundSession}
          chatBoxValue={SUGGESTED_PROMPT}
          onIsReady={() => setBoundSession(session)}
          style={contentEditorStyle}
        />
        <InfoPanel width="260px" bodyPadding="0" contentColumn>
          <ChatTranscript session={session} />
        </InfoPanel>
      </div>
    </div>
  );
}
