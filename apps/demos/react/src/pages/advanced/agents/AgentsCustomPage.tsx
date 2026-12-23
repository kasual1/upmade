import { useState } from "react";
import {
  UpmadeAgent,
  type UpmadeChatBoxAgentItem,
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeWorkspace,
} from "@upmade/react-editor";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { createSeedObjects } from "../../../const/seed-objects";
import { editorStyle, hostStyle } from "../../shared/demo-shared";
import { createAgentsTransport, SUGGESTED_PROMPT } from "./agents-script";

const THEMES = [reactThemeLight, reactThemeDark];

/** The agents "Add agent" offers, in place of Pink, Green and Yellow. `shape` is the face each one shows. */
const AGENT_ITEMS: UpmadeChatBoxAgentItem[] = [
  { id: "designer", label: "Designer", color: "#7C3AED", shape: "circle" },
  { id: "writer", label: "Writer", color: "#0EA5E9", shape: "pill" },
];

export function AgentsCustomPage() {
  const [workspaces] = useState(() => [new UpmadeWorkspace({ objects: createSeedObjects() })]);

  // On the board from the start, and selected above the chat box with chatBoxAgentId="helper". Its color matches no
  // item, so it shows a dot instead of a face.
  const [agents] = useState(() => [new UpmadeAgent({ id: "helper", name: "Helper", color: "#F59E0B" })]);

  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  const [session] = useState(() => new UpmadeChatSession({ transport: createAgentsTransport() }));

  return (
    <div style={hostStyle}>
      <UpmadeEditor
        editorId="agents-custom"
        chatBoxAgentId="helper"
        theme="light"
        themes={THEMES}
        workspaces={workspaces}
        agents={agents}
        isChatBoxVisible={true}
        isChatBoxAddAgentVisible={true}
        chatBoxAgentItems={AGENT_ITEMS}
        chatSession={session}
        chatBoxValue={SUGGESTED_PROMPT}
        style={editorStyle}
      />
    </div>
  );
}
