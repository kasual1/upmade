import { useRef, useState } from "react";
import { HTMLUpmadeEditorElement, UpmadeEditor, UpmadeWidgetObject, type UpmadeBaseObject } from "@upmade/react-editor";
import { checklistWidget, type Checklist } from "@upmade/widget-checklist";
import { InfoPanel, InfoPanelToggle, useInfoPanel } from "../../../components/InfoPanel";
import { Toolbar } from "../../../components/Toolbar";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { contentEditorStyle, contentStyle, hostStyle } from "../../shared/demo-shared";

const THEMES = [reactThemeLight, reactThemeDark];
const WIDGETS = [checklistWidget];
const TASKS: Checklist["data"] = {
  title: "Summer party",
  items: {
    music: { text: "Choose the music", done: true, order: 1 },
    cake: { text: "Order the cake", done: false, order: 2 },
  },
};

export function WidgetsControlPage() {
  const editorRef = useRef<HTMLUpmadeEditorElement | null>(null);
  const infoPanel = useInfoPanel({ hasToolbarToggle: true, showOnMobile: true });
  const [checklist, setChecklist] = useState<UpmadeWidgetObject<Checklist> | null>(null);
  const [data, setData] = useState<Checklist["data"] | null>(null);
  const [exportedText, setExportedText] = useState("");
  const tasks = Object.values(data?.items ?? {});

  function onObjectsChange(objects: UpmadeBaseObject[]) {
    const widget = objects.find((object): object is UpmadeWidgetObject<Checklist> => object instanceof UpmadeWidgetObject);
    setChecklist(widget ?? null);
    setData(widget?.data ?? null);
  }

  async function addTask() {
    if (!checklist) return;
    await editorRef.current?.callWidget(checklist, "add_items", { texts: ["Water the plants"] });
  }

  async function completeAll() {
    if (!checklist) return;
    const items = Object.fromEntries(Object.keys(checklist.data.items).map((id) => [id, { done: true }]));
    await editorRef.current?.updateWidget(checklist, { items });
  }

  async function exportText() {
    if (!checklist) return;
    const file = await editorRef.current?.exportWidget(checklist, "txt");
    setExportedText((await file?.text()) ?? "");
  }

  return (
    <div style={hostStyle}>
      <Toolbar>
        <button disabled={!checklist} onClick={() => void addTask()}>Add Task</button>
        <button disabled={!checklist} onClick={() => void completeAll()}>Complete All</button>
        <button disabled={!checklist} onClick={() => void exportText()}>Export Text</button>
        <InfoPanelToggle panel={infoPanel} />
      </Toolbar>
      <div style={contentStyle}>
        <UpmadeEditor
          ref={editorRef}
          editorId="widgets-control"
          theme="light"
          themes={THEMES}
          widgets={WIDGETS}
          isPanningEnabled={false}
          isZoomingEnabled={false}
          isMoreMenuVisible={false}
          isWorkspaceManagerVisible={false}
          onIsReady={() => void editorRef.current?.addWidget(checklistWidget, { x: -160, y: -185, width: 320, height: 300, data: TASKS })}
          onObjectsChange={(event) => onObjectsChange(event.detail)}
          style={contentEditorStyle}
        />
        <InfoPanel panel={infoPanel} width="220px">
          <h3>{data?.title ?? "No checklist"}</h3>
          <p>{tasks.filter((task) => task.done).length} of {tasks.length} done</p>
          <h3>Export</h3>
          <pre style={{ margin: 0, whiteSpace: "pre-wrap" }}>{exportedText}</pre>
        </InfoPanel>
      </div>
    </div>
  );
}
