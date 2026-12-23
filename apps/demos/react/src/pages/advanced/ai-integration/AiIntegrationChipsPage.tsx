import { useRef, useState } from "react";
import {
  createScriptedTransport,
  type HTMLUpmadeEditorElement,
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeWorkspace,
} from "@upmade/react-editor";
import { ChatTranscript } from "../../../components/ChatTranscript";
import { InfoPanel } from "../../../components/InfoPanel";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { createSeedObjects } from "../../../const/seed-objects";
import { contentEditorStyle, contentStyle, hostStyle } from "../../shared/demo-shared";
import { answerChipsPrompt, SUGGESTED_PROMPT } from "./chips-script";

const THEMES = [reactThemeLight, reactThemeDark];

export function AiIntegrationChipsPage() {
  const editorRef = useRef<HTMLUpmadeEditorElement | null>(null);
  const [workspaces] = useState(() => [new UpmadeWorkspace({ objects: createSeedObjects() })]);
  const [isSelectionReferenced, setIsSelectionReferenced] = useState(true);
  const [session] = useState(
    () =>
      new UpmadeChatSession({
        transport: createScriptedTransport(answerChipsPrompt, {
          delayMs: 400,
          stream: { chunkSize: 40, chunkDelayMs: 12 },
        }),
      }),
  );

  async function selectCircle() {
    const editor = editorRef.current;
    const circle = (await editor?.getAllObjects())?.find(object => object.name === "Circle");
    if (editor && circle) {
      await editor.selectObjects([circle]);
    }
  }

  return (
    <div style={hostStyle}>
      <div style={contentStyle}>
        <UpmadeEditor
          ref={editorRef}
          editorId="ai-integration-chips"
          theme="light"
          themes={THEMES}
          workspaces={workspaces}
          isPanningEnabled={false}
          isZoomingEnabled={false}
          isChatBoxVisible={true}
          chatSession={session}
          isSelectionReferenced={isSelectionReferenced}
          chatBoxValue={SUGGESTED_PROMPT}
          onIsSelectionReferencedChange={event => setIsSelectionReferenced(event.detail)}
          onIsReady={() => void selectCircle()}
          style={contentEditorStyle}
        />
        <InfoPanel width="260px" bodyPadding="0" contentColumn>
          <ChatTranscript session={session} />
        </InfoPanel>
      </div>
    </div>
  );
}
