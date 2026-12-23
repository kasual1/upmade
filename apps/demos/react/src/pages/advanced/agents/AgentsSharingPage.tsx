import { useState, type ChangeEvent } from "react";
import {
  BroadcastSyncProvider,
  createScriptedTransport,
  type IUpmadeUser,
  UpmadeAgent,
  UpmadeChatSession,
  UpmadeEditor,
  type UpmadeSyncConfig,
  UpmadeWorkspace,
} from "@upmade/react-editor";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { editorStyle, hostStyle, toolbarStyle } from "../../shared/demo-shared";
import { answerFlowchartPrompt, SUGGESTED_PROMPT } from "../ai-integration/canvas-tools-script";

const THEMES = [reactThemeLight, reactThemeDark];

/** The colors the tabs' Assistants are picked from. */
const COLORS = ["#7C3AED", "#0EA5E9", "#F59E0B", "#10B981", "#EC4899"];

/** Off: the other tab no longer sees the Assistant, at once. Its changes still sync. */
function shareAgent(agent: UpmadeAgent, isShared: boolean) {
  agent.broadcast = isShared;
}

export function AgentsSharingPage() {
  // Awareness shares presence between the tabs: each tab sees the other tab's agent at work.
  const [syncConfig] = useState<UpmadeSyncConfig>(() => ({ providers: [BroadcastSyncProvider.with({ awareness: true })] }));
  const [tabId] = useState(() => Math.random().toString(36).slice(2, 6));
  // One user per tab, so the other tab counts as a collaborator.
  const [user] = useState<IUpmadeUser>(() => ({ id: `tab-${tabId}`, displayName: `Tab ${tabId}` }));
  // A fixed ID, so both tabs open the same board. No seed objects, or each tab would add its own copies.
  const [workspaces] = useState(() => [new UpmadeWorkspace({ id: "agents-sharing-demo", name: "Sharing" })]);

  // Each tab has its own Assistant, named after the tab, in a color picked from the tab ID.
  const [agent] = useState(
    () =>
      new UpmadeAgent({
        id: `assistant-${tabId}`,
        name: `Assistant ${tabId}`,
        color: COLORS[parseInt(tabId, 36) % COLORS.length],
      }),
  );
  const [isShared, setIsShared] = useState(agent.broadcast);

  // The model works through the Assistant's cursor.
  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  const [session] = useState(
    () =>
      new UpmadeChatSession({
        agent,
        transport: createScriptedTransport(answerFlowchartPrompt, {
          delayMs: 400,
          stream: { chunkSize: 40, chunkDelayMs: 12 },
        }),
      }),
  );

  function changeShared(event: ChangeEvent<HTMLInputElement>) {
    shareAgent(agent, event.target.checked);
    setIsShared(event.target.checked);
  }

  return (
    <div style={hostStyle}>
      <div style={toolbarStyle}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, color: "#333", cursor: "pointer" }}>
          <input type="checkbox" checked={isShared} onChange={changeShared} />
          <span>Share my agent</span>
        </label>
        <span style={{ marginLeft: "auto", fontSize: 12, color: "#888" }}>Open this page in a second tab</span>
      </div>
      <UpmadeEditor
        editorId="agents-sharing"
        syncConfig={syncConfig}
        user={user}
        theme="light"
        themes={THEMES}
        workspaces={workspaces}
        isMoreMenuVisible={false}
        isWorkspaceManagerVisible={false}
        isChatBoxVisible={true}
        chatSession={session}
        chatBoxValue={SUGGESTED_PROMPT}
        style={editorStyle}
      />
    </div>
  );
}
