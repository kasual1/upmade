import { useState } from "react";
import {
  createScriptedTransport,
  type UpmadeChatBoxAgentItem,
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeWorkspace,
} from "@upmade/react-editor";
import { reactThemeLight } from "../../../const/react-theme-light";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { answerDemoPrompt, SUGGESTED_PROMPT } from "./chat-script";

const USER = { id: "demo-user", name: "Demo User" };

/** The agents "Add agent" and the "@" menu offer, in place of Pink, Green and Yellow. */
const AGENT_ITEMS: UpmadeChatBoxAgentItem[] = [
  { id: "designer", label: "Designer", color: "#7C3AED", shape: "circle" },
  { id: "writer", label: "Writer", color: "#0EA5E9", shape: "pill" },
];

export function AiIntegrationCustomAgentsPage() {
  const [workspaces] = useState(() => [new UpmadeWorkspace()]);
  // One session for the whole chat box: a prompt addressed to an agent runs in that agent's own session
  // (`session.forAgent(agent)`), so several agents can work at once.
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
        editorId="ai-integration-custom-agents"
        theme="light"
        themes={[reactThemeLight, reactThemeDark]}
        workspaces={workspaces}
        user={USER}
        isChatBoxVisible={true}
        isChatBoxAddAgentVisible={true}
        chatBoxAgentItems={AGENT_ITEMS}
        chatSession={session}
        chatBoxAgentId="designer"
        chatBoxValue={SUGGESTED_PROMPT}
        isMoreMenuVisible={false}
        isWorkspaceManagerVisible={false}
        style={{ flex: 1, minHeight: 0 }}
      />
    </div>
  );
}
