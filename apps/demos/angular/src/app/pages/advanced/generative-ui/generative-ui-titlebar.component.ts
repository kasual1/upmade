import {
  ChangeDetectionStrategy,
  Component,
  signal,
  viewChild,
} from '@angular/core';
import {
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeIframeObject,
  UpmadeObjectConfig,
  UpmadeObjectTitlebarActionEvent,
  UpmadeObjectTitlebarConfig,
  UpmadeWorkspace,
} from '@upmade/angular-editor';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { BUILD_PROMPT, createWidgetTransport } from './widget-script';

@Component({
  selector: 'app-generative-ui-titlebar',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <upmade-editor
      editorId="generative-ui-titlebar"
      [theme]="'light'"
      [themes]="themes"
      [workspaces]="workspaces()"
      [objectConfig]="objectConfig"
      [objectTitlebar]="objectTitlebar"
      [isPanningEnabled]="false"
      [isZoomingEnabled]="false"
      [isChatBoxVisible]="true"
      [chatSession]="session"
      [chatBoxValue]="suggestedPrompt"
      (objectTitlebarAction)="onTitlebarAction($event)"
    ></upmade-editor>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
      font-family: Roboto, sans-serif;
    }
    upmade-editor {
      flex: 1;
      min-height: 0;
    }
  `,
})
export class GenerativeUiTitlebarComponent {
  readonly editor = viewChild.required(UpmadeEditor);

  readonly suggestedPrompt = BUILD_PROMPT;

  // The timer draws its own outline, so the editor adds no shadow and only rounds the corners to match.
  readonly themes = [angularThemeLight, angularThemeDark].map((theme) => ({
    ...theme,
    iframe: { borderRadius: '22px', boxShadow: 'none' },
    loadingPlaceholder: { ...theme.loadingPlaceholder, boxShadow: 'none' },
  }));

  readonly workspaces = signal([new UpmadeWorkspace()]);

  // Widgets get a titlebar. It shows the name the model gave the widget, already over its placeholder.
  readonly objectConfig: UpmadeObjectConfig = {
    hasTitlebar: (object) => object instanceof UpmadeIframeObject,
  };

  // The title stays on the left (the default); a color menu goes on the right.
  readonly objectTitlebar: UpmadeObjectTitlebarConfig = {
    right: [
      {
        id: 'color',
        type: 'menu',
        icon: 'palette',
        tooltip: 'Color',
        items: [
          { id: 'pink', label: 'Pink' },
          { id: 'blue', label: 'Blue' },
          { id: 'green', label: 'Green' },
          { id: 'purple', label: 'Purple' },
        ],
      },
    ],
  };

  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  readonly session = new UpmadeChatSession({
    canvasTools: { iframes: true },
    transport: createWidgetTransport(),
  });

  // A menu item sends the model a prompt about its widget: the chip tells the model which one.
  async onTitlebarAction(
    event: CustomEvent<UpmadeObjectTitlebarActionEvent>,
  ): Promise<void> {
    const { elementId, menuItemId, objectId } = event.detail;
    if (elementId !== 'color' || !menuItemId) {
      return;
    }
    const widget = await this.editor().getObjectById(objectId);
    // Still being written: there is no code to change yet.
    if (!widget || widget.isLoading) {
      return;
    }
    // While a prompt runs, send() sends nothing and resolves with { status: 'busy' }.
    void this.session.send({
      text: `Make it ${menuItemId}`,
      chips: [{ id: objectId, label: widget.name ?? 'Widget', objectId }],
    });
  }
}
