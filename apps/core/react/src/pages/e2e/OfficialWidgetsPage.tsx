import { BroadcastSyncProvider, IndexedDBSyncProvider, UpmadeEditor, UpmadeWorkspace } from "@upmade/react-editor";
import { documentWidget } from "@upmade/widget-document";
import { spreadsheetWidget } from "@upmade/widget-spreadsheet";

const syncConfig = { providers: [IndexedDBSyncProvider, BroadcastSyncProvider] };
const workspaces = [new UpmadeWorkspace({ id: "official-widgets", name: "Official widgets" })];
const widgets = [documentWidget, spreadsheetWidget];

export function OfficialWidgetsPage() {
  return (
    <div className="app">
      <UpmadeEditor theme="light" syncConfig={syncConfig} workspaces={workspaces} activeWorkspaceId="official-widgets" widgets={widgets} />
    </div>
  );
}
