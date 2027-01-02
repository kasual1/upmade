import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { BroadcastSyncProvider, IndexedDBSyncProvider, UpmadeEditor, UpmadeWorkspace } from '@upmade/angular-editor';
import { checklistWidget } from '@upmade/widget-checklist';

@Component({
  selector: 'app-widgets-page',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:render-app)': 'render()' },
  template: `
    <upmade-editor
      theme="light"
      [syncConfig]="syncConfig"
      [workspaces]="workspaces"
      activeWorkspaceId="widgets"
      [widgets]="widgets()"
    ></upmade-editor>
  `,
})
export class WidgetsPageComponent {
  syncConfig = { providers: [IndexedDBSyncProvider, BroadcastSyncProvider] };
  workspaces = [new UpmadeWorkspace({ id: 'widgets', name: 'Widgets' })];
  widgets = signal([{ widget: checklistWidget }]);

  /** Registers the same widgets again. Tests cause it with the event `render-app`. */
  render() {
    this.widgets.update(([{ widget }]) => [{ widget }]);
  }
}
