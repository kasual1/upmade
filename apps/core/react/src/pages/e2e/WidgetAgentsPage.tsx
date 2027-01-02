import { useState } from "react";
import { createScriptedTransport, UpmadeAgent, UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from "@upmade/react-editor";
import type { UpmadeChatMessage, UpmadeScriptedAnswer } from "@upmade/react-editor";
import { checklistWidget } from "@upmade/widget-checklist";
import { documentWidget } from "@upmade/widget-document";
import { spreadsheetWidget } from "@upmade/widget-spreadsheet";

const workspaces = [new UpmadeWorkspace({ id: "widget-agents", name: "Widgets and agents" })];
const syncConfig = { providers: [] };
const widgets = [checklistWidget, documentWidget, spreadsheetWidget];

const textOf = ({ parts }: UpmadeChatMessage) => parts.map(part => (part.type === "text" ? part.text : "")).join("");
const outputsOf = ({ parts }: UpmadeChatMessage) => parts.flatMap(part => (part.type === "tool-result" ? [JSON.parse(part.output)] : []));

/** Plays the model: a prompt is the JSON of its answers. "{created}" in them is the ID of the first object it created. */
function answer(messages: UpmadeChatMessage[]): UpmadeScriptedAnswer {
  const start = messages.map(({ role }) => role).lastIndexOf("user");
  const answers: UpmadeScriptedAnswer[] = JSON.parse(textOf(messages[start]));
  const turn = messages.slice(start + 1);
  const created = turn.flatMap(outputsOf).find(output => output.objectIds)?.objectIds[0];
  const next = answers[turn.filter(({ role }) => role === "assistant").length] ?? { text: "Done." };
  return JSON.parse(JSON.stringify(next).replace(/\{created\}/g, created));
}

/** For tests that add agents. */
Object.assign(window, { UpmadeAgent });

export function WidgetAgentsPage() {
  const [session] = useState(() => new UpmadeChatSession({ transport: createScriptedTransport(({ messages }) => answer(messages)) }));
  return (
    <div className="app">
      <UpmadeEditor theme="light" syncConfig={syncConfig} workspaces={workspaces} activeWorkspaceId="widget-agents" widgets={widgets} isChatBoxVisible={true} chatSession={session} />
    </div>
  );
}
