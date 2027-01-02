import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BroadcastSyncProvider, IndexedDBSyncProvider, UpmadeEditor, UpmadeWorkspace } from '@upmade/angular-editor';
import { checklistWidget } from '@upmade/widget-checklist';

@Component({
  selector: 'app-widgets-page',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <upmade-editor
      theme="light"
      [syncConfig]="syncConfig"
      [workspaces]="workspaces"
      activeWorkspaceId="widgets"
      [widgets]="widgets"
    ></upmade-editor>
  `,
})
export class WidgetsPageComponent {
  syncConfig = { providers: [IndexedDBSyncProvider, BroadcastSyncProvider] };
  workspaces = [new UpmadeWorkspace({ id: 'widgets', name: 'Widgets' })];
  widgets = [checklistWidget];
}
