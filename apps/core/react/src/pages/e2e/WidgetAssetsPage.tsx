import { BroadcastSyncProvider, IndexedDBSyncProvider, UpmadeEditor, UpmadeWorkspace } from "@upmade/react-editor";
import { photoWidget } from "@upmade/widget-photo";
import { removeBackground } from "./remove-background";

const syncConfig = { providers: [IndexedDBSyncProvider, BroadcastSyncProvider] };
const workspaces = [new UpmadeWorkspace({ id: "photos", name: "Photos" }), new UpmadeWorkspace({ id: "more-photos", name: "More photos" })];
const widgets = [{ widget: photoWidget, services: { "remove-background": removeBackground } }];

export function WidgetAssetsPage() {
  return (
    <div className="app">
      <UpmadeEditor theme="light" syncConfig={syncConfig} workspaces={workspaces} activeWorkspaceId="photos" widgets={widgets} />
    </div>
  );
}
