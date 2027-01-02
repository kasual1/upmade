import { BroadcastSyncProvider, IndexedDBSyncProvider, UpmadeEditor, UpmadeWorkspace } from "@upmade/react-editor";
import { checklistWidget } from "@upmade/widget-checklist";

const syncConfig = { providers: [IndexedDBSyncProvider, BroadcastSyncProvider] };
const workspaces = [new UpmadeWorkspace({ id: "widgets", name: "Widgets" })];
const widgets = [checklistWidget];

export function WidgetsPage() {
  return (
    <div className="app">
      <UpmadeEditor theme="light" syncConfig={syncConfig} workspaces={workspaces} activeWorkspaceId="widgets" widgets={widgets} />
    </div>
  );
}
