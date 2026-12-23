import { useState } from "react";
import { UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from "@upmade/react-editor";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { createSeedObjects } from "../../../const/seed-objects";
import { editorStyle, hostStyle } from "../../shared/demo-shared";
import { createAgentsTransport, SUGGESTED_PROMPT } from "./agents-script";

const THEMES = [reactThemeLight, reactThemeDark];

export function AgentsChatBoxPage() {
  const [workspaces] = useState(() => [new UpmadeWorkspace({ objects: createSeedObjects() })]);

  // isChatBoxAddAgentVisible shows "Add agent" above the chat box, where users bring Pink, Green and Yellow onto the
  // board; chatBoxAgentId="pink" starts with Pink. Each prompt runs as the agent selected there, in that agent's own
  // session (session.forAgent()), so several agents can work at once.
  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  const [session] = useState(() => new UpmadeChatSession({ transport: createAgentsTransport() }));

  return (
    <div style={hostStyle}>
      <UpmadeEditor
        editorId="agents-chat-box"
        chatBoxAgentId="pink"
        theme="light"
        themes={THEMES}
        workspaces={workspaces}
        isChatBoxVisible={true}
        isChatBoxAddAgentVisible={true}
        chatSession={session}
        chatBoxValue={SUGGESTED_PROMPT}
        style={editorStyle}
      />
    </div>
  );
}
