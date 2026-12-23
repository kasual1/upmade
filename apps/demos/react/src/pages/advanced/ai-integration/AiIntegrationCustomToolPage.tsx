import { useState } from "react";
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor } from "@upmade/react-editor";
import { ChatTranscript } from "../../../components/ChatTranscript";
import { InfoPanel } from "../../../components/InfoPanel";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { contentEditorStyle, contentStyle, hostStyle } from "../../shared/demo-shared";
import { answerReportPrompt, SUGGESTED_PROMPT } from "./custom-tool-script";
import { addSalesReportTool } from "./sales-report-tool";

const THEMES = [reactThemeLight, reactThemeDark];

export function AiIntegrationCustomToolPage() {
  // Created once: the session keeps the conversation and runs the model's tool calls on the canvas.
  const [session] = useState(
    () =>
      new UpmadeChatSession({
        transport: createScriptedTransport(answerReportPrompt, {
          delayMs: 400,
          stream: { chunkSize: 40, chunkDelayMs: 12 },
        }),
        tools: [addSalesReportTool],
      }),
  );

  return (
    <div style={hostStyle}>
      <div style={contentStyle}>
        <UpmadeEditor
          editorId="ai-integration-custom-tool"
          theme="light"
          themes={THEMES}
          isPanningEnabled={false}
          isZoomingEnabled={false}
          isChatBoxVisible={true}
          chatSession={session}
          chatBoxValue={SUGGESTED_PROMPT}
          style={contentEditorStyle}
        />
        <InfoPanel width="260px" bodyPadding="0" contentColumn>
          <ChatTranscript session={session} />
        </InfoPanel>
      </div>
    </div>
  );
}
