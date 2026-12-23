import { useState } from "react";
import {
  createScriptedTransport,
  UpmadeAgent,
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeWorkspace,
} from "@upmade/react-editor";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { createSeedObjects } from "../../../const/seed-objects";
import { editorStyle, hostStyle } from "../../shared/demo-shared";
import { answerFlowchartPrompt, SUGGESTED_PROMPT } from "../ai-integration/canvas-tools-script";

const THEMES = [reactThemeLight, reactThemeDark];

/** Your logo, as SVG markup or an image URL. */
const LOGO =
  '<svg viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#7C3AED"/>' +
  '<path d="M12 5l1.8 5.2L19 12l-5.2 1.8L12 19l-1.8-5.2L5 12l5.2-1.8z" fill="#fff"/></svg>';

function createAssistant(): UpmadeAgent {
  // `cursorIcon` shows your logo on the cursor label in place of the dot.
  const agent = new UpmadeAgent({ id: "assistant", name: "Assistant", color: "#7C3AED", cursorIcon: LOGO });
  // The buttons that show while the label is hovered: Undo, then the agent's default X, which sends it back behind
  // the chat box.
  agent.cursorActions = [{ id: "undo", icon: "undo", label: "Undo", onClick: () => void agent.undo() }, ...agent.cursorActions];
  return agent;
}

export function AgentsCursorLabelPage() {
  const [workspaces] = useState(() => [new UpmadeWorkspace({ objects: createSeedObjects() })]);

  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  const [session] = useState(
    () =>
      new UpmadeChatSession({
        agent: createAssistant(),
        transport: createScriptedTransport(answerFlowchartPrompt, {
          delayMs: 400,
          stream: { chunkSize: 40, chunkDelayMs: 12 },
        }),
      }),
  );

  // Bound once the editor is ready, so that the Assistant starts behind the chat box.
  const [boundSession, setBoundSession] = useState<UpmadeChatSession>();

  return (
    <div style={hostStyle}>
      <UpmadeEditor
        editorId="agents-cursor-label"
        theme="light"
        themes={THEMES}
        workspaces={workspaces}
        isChatBoxVisible={true}
        chatSession={boundSession}
        chatBoxValue={SUGGESTED_PROMPT}
        onIsReady={() => setBoundSession(session)}
        style={editorStyle}
      />
    </div>
  );
}
