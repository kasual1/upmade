import { useEffect, useRef, useState } from "react";
import {
  createScriptedTransport,
  type HTMLUpmadeEditorElement,
  UpmadeChatSession,
  UpmadeEditor,
} from "@upmade/react-editor";
import { documentWidget } from "@upmade/widget-document";
import { spreadsheetWidget } from "@upmade/widget-spreadsheet";
import { ChatTranscript } from "../../../components/ChatTranscript";
import { InfoPanel, InfoPanelToggle, useInfoPanel } from "../../../components/InfoPanel";
import { Toolbar } from "../../../components/Toolbar";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { contentEditorStyle, contentStyle, hostStyle } from "../../shared/demo-shared";
import { answerWidgetsPrompt, LABELS_PROMPT, TOTAL_PROMPT } from "./agents-script";
import { listCustomersTool } from "./customers-tool";
import { BUDGET } from "./widgets-content";

const THEMES = [reactThemeLight, reactThemeDark];
const WIDGETS = [documentWidget, spreadsheetWidget];

export function WidgetsAgentsPage() {
  const editorRef = useRef<HTMLUpmadeEditorElement | null>(null);
  const infoPanel = useInfoPanel({ hasToolbarToggle: true, showOnMobile: true });
  const [chatBoxValue, setChatBoxValue] = useState(LABELS_PROMPT);
  // Created once. The model gets the tools for widgets because widgets are registered.
  const [session] = useState(
    () =>
      new UpmadeChatSession({
        transport: createScriptedTransport(answerWidgetsPrompt, {
          delayMs: 400,
          stream: { chunkSize: 40, chunkDelayMs: 12 },
        }),
        tools: [listCustomersTool],
      }),
  );
  const [canUndo, setCanUndo] = useState(false);

  useEffect(() => session.on("change", () => setCanUndo(!session.running)), [session]);

  async function onReady() {
    const editor = editorRef.current;
    const sheet = await editor?.addWidget(spreadsheetWidget, { name: "Budget", x: -170, y: -180, width: 340, height: 300 });
    if (!editor || !sheet) return;

    await editor.callWidget(sheet, "set_cells", { cells: BUDGET });
    await editor.callWidget(sheet, "format_cells", { range: "A1:C1", format: { bold: true, border: "bottom" } });
    await editor.callWidget(sheet, "format_cells", { range: "B:C", format: { number: "currency:EUR:0", align: "right" } });
  }

  /** The model works as the user, so everything a prompt changed is one step for undo. */
  async function undoPrompt() {
    await editorRef.current?.undo();
    setCanUndo(false);
  }

  return (
    <div style={hostStyle}>
      <Toolbar>
        <button onClick={() => setChatBoxValue(LABELS_PROMPT)}>Address Labels</button>
        <button onClick={() => setChatBoxValue(TOTAL_PROMPT)}>Total Row</button>
        <button disabled={!canUndo} onClick={() => void undoPrompt()}>Undo</button>
        <InfoPanelToggle panel={infoPanel} />
      </Toolbar>
      <div style={contentStyle}>
        <UpmadeEditor
          ref={editorRef}
          editorId="widgets-agents"
          theme="light"
          themes={THEMES}
          widgets={WIDGETS}
          isPanningEnabled={false}
          isZoomingEnabled={false}
          isMoreMenuVisible={false}
          isWorkspaceManagerVisible={false}
          isChatBoxVisible={true}
          chatSession={session}
          chatBoxValue={chatBoxValue}
          onChatSubmit={() => setChatBoxValue("")}
          onIsReady={() => void onReady()}
          onObjectsRemoved={() => void editorRef.current?.centerAllObjects()}
          style={contentEditorStyle}
        />
        <InfoPanel panel={infoPanel} width="260px" bodyPadding="0" contentColumn>
          <ChatTranscript session={session} />
        </InfoPanel>
      </div>
    </div>
  );
}
