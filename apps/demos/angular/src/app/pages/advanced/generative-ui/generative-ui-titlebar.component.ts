import {
  ChangeDetectionStrategy,
  Component,
  viewChild,
} from '@angular/core';
import {
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeIframeObject,
  UpmadeObjectConfig,
  UpmadeObjectTitlebarActionEvent,
  UpmadeObjectTitlebarConfig,
} from '@upmade/angular-editor';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { BUILD_PROMPT, createGenerativeUiTransport } from './widget-script';

@Component({
  selector: 'app-generative-ui-titlebar',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <upmade-editor
      editorId="generative-ui-titlebar"
      [theme]="'light'"
      [themes]="themes"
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

  readonly themes = [angularThemeLight, angularThemeDark].map((theme) => ({
    ...theme,
    iframe: { borderRadius: '22px', boxShadow: 'none' },
    loadingPlaceholder: { ...theme.loadingPlaceholder, boxShadow: 'none' },
  }));

  readonly objectConfig: UpmadeObjectConfig = {
    isRotatable: (object) => !(object instanceof UpmadeIframeObject),
    hasTitlebar: (object) => object instanceof UpmadeIframeObject,
  };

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

  readonly session = new UpmadeChatSession({
    transport: createGenerativeUiTransport(),
  });

  async onTitlebarAction(
    event: CustomEvent<UpmadeObjectTitlebarActionEvent>,
  ): Promise<void> {
    const { elementId, menuItemId, objectId } = event.detail;

    if (elementId !== 'color' || !menuItemId) {
      return;
    }

    const ui = await this.editor().getObjectById(objectId);

    if (!ui || ui.isLoading) {
      return;
    }

    void this.session.send({
      text: `Make it ${menuItemId}`,
      chips: [{ id: objectId, label: ui.name ?? 'Generated UI', objectId }],
    });
  }
}
