import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
  viewChild,
} from '@angular/core';
import { UpmadeBaseObject, UpmadeEditor, UpmadeWidgetObject } from '@upmade/angular-editor';
import { checklistWidget, type Checklist } from '@upmade/widget-checklist';
import {
  InfoPanelComponent,
  InfoPanelToggleComponent,
} from '../../../components/info-panel.component';
import { ToolbarComponent } from '../../../components/toolbar.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';

const TASKS: Checklist['data'] = {
  title: 'Summer party',
  items: {
    music: { text: 'Choose the music', done: true, order: 1 },
    cake: { text: 'Order the cake', done: false, order: 2 },
  },
};

@Component({
  selector: 'app-widgets-control',
  imports: [UpmadeEditor, InfoPanelComponent, InfoPanelToggleComponent, ToolbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-toolbar>
      <button [disabled]="!checklist()" (click)="addTask()">Add Task</button>
      <button [disabled]="!checklist()" (click)="completeAll()">Complete All</button>
      <button [disabled]="!checklist()" (click)="exportText()">Export Text</button>
      <app-info-panel-toggle [panel]="infoPanel"></app-info-panel-toggle>
    </app-toolbar>
    <div class="content">
      <upmade-editor
        editorId="widgets-control"
        [theme]="'light'"
        [themes]="themes"
        [widgets]="widgets"
        [isPanningEnabled]="false"
        [isZoomingEnabled]="false"
        [isMoreMenuVisible]="false"
        [isWorkspaceManagerVisible]="false"
        (isReady)="onReady()"
        (objectsChange)="onObjectsChange($event)"
      ></upmade-editor>
      <app-info-panel #infoPanel [hasToolbarToggle]="true" [showOnMobile]="true">
        <h3>{{ data()?.title ?? 'No checklist' }}</h3>
        <p>{{ doneCount() }} of {{ tasks().length }} done</p>
        <h3>Export</h3>
        <pre>{{ exportedText() }}</pre>
      </app-info-panel>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
      font-family: Roboto, sans-serif;
    }
    .content {
      display: flex;
      flex: 1;
      min-height: 0;
      position: relative;
    }
    upmade-editor {
      flex: 1;
      min-width: 0;
    }
    app-info-panel {
      --demo-info-panel-width: 220px;
    }
    pre {
      margin: 0;
      white-space: pre-wrap;
    }
  `,
})
export class WidgetsControlComponent {
  readonly editor = viewChild.required(UpmadeEditor);

  readonly themes = [angularThemeLight, angularThemeDark];
  readonly widgets = [checklistWidget];

  readonly checklist = signal<UpmadeWidgetObject<Checklist> | null>(null);
  readonly data = signal<Checklist['data'] | null>(null);
  readonly exportedText = signal('');
  readonly tasks = computed(() => Object.values(this.data()?.items ?? {}));
  readonly doneCount = computed(() => this.tasks().filter((task) => task.done).length);

  onReady(): void {
    void this.editor().addWidget(checklistWidget, { x: -160, y: -185, width: 320, height: 300, data: TASKS });
  }

  onObjectsChange(event: CustomEvent<UpmadeBaseObject[]>): void {
    const widget = event.detail.find(
      (object): object is UpmadeWidgetObject<Checklist> => object instanceof UpmadeWidgetObject,
    );
    this.checklist.set(widget ?? null);
    this.data.set(widget?.data ?? null);
  }

  async addTask(): Promise<void> {
    const checklist = this.checklist();
    if (!checklist) return;

    await this.editor().callWidget(checklist, 'add_items', { texts: ['Water the plants'] });
  }

  async completeAll(): Promise<void> {
    const checklist = this.checklist();
    if (!checklist) return;

    const items = Object.fromEntries(Object.keys(checklist.data.items).map((id) => [id, { done: true }]));
    await this.editor().updateWidget(checklist, { items });
  }

  async exportText(): Promise<void> {
    const checklist = this.checklist();
    if (!checklist) return;

    const file = await this.editor().exportWidget(checklist, 'txt');
    this.exportedText.set(await file.text());
  }
}
