import { useEffect, useReducer } from "react";
import { BroadcastSyncProvider, IndexedDBSyncProvider, UpmadeEditor, UpmadeWorkspace } from "@upmade/react-editor";
import { checklistWidget } from "@upmade/widget-checklist";

const syncConfig = { providers: [IndexedDBSyncProvider, BroadcastSyncProvider] };
const workspaces = [new UpmadeWorkspace({ id: "widgets", name: "Widgets" })];

/** Registers the widgets in the JSX, so again with every render. A test causes one with the event `render-app`. */
export function WidgetsPage() {
  const [, render] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    addEventListener("render-app", render);
    return () => removeEventListener("render-app", render);
  }, []);

  return (
    <div className="app">
      <UpmadeEditor theme="light" syncConfig={syncConfig} workspaces={workspaces} activeWorkspaceId="widgets" widgets={[{ widget: checklistWidget }]} />
    </div>
  );
}
