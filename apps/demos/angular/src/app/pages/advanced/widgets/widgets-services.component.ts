import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import {
  HttpAssetProvider,
  UpmadeEditor,
  type UpmadeWidgetObject,
  type UpmadeWidgetRegistration,
} from '@upmade/angular-editor';
import { photoWidget } from '@upmade/widget-photo';
import { InfoPanelComponent, InfoPanelToggleComponent } from '../../../components/info-panel.component';
import { ToolbarComponent } from '../../../components/toolbar.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { removeBackground } from './remove-background';

@Component({
  selector: 'app-widgets-services',
  imports: [UpmadeEditor, InfoPanelComponent, InfoPanelToggleComponent, ToolbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-toolbar>
      <button [disabled]="!photo()" (click)="removePhotoBackground()">Remove Background</button>
      <app-info-panel-toggle [panel]="infoPanel"></app-info-panel-toggle>
    </app-toolbar>
    <div class="content">
      <upmade-editor
        editorId="widgets-services"
        [theme]="'light'"
        [themes]="themes"
        [widgets]="widgets"
        [assetStorageConfig]="assetStorage"
        [isPanningEnabled]="false"
        [isZoomingEnabled]="false"
        [isMoreMenuVisible]="false"
        [isWorkspaceManagerVisible]="false"
        (isReady)="onReady()"
      ></upmade-editor>
      <app-info-panel #infoPanel [hasToolbarToggle]="true" [showOnMobile]="true">
        <h3>Service Calls</h3>
        @if (log().length === 0) {
          <p>Remove the background, and the app logs the call here.</p>
        }
        <pre>{{ log().join('\\n') }}</pre>
      </app-info-panel>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; font-family: Roboto, sans-serif; }
    .content { display: flex; flex: 1; min-height: 0; position: relative; }
    upmade-editor { flex: 1; min-width: 0; }
    app-info-panel { --demo-info-panel-width: 240px; }
    pre { margin: 0; white-space: pre-wrap; }
  `,
})
export class WidgetsServicesComponent {
  readonly editor = viewChild.required(UpmadeEditor);

  readonly photo = signal<UpmadeWidgetObject | null>(null);
  readonly log = signal<string[]>([]);

  readonly themes = [angularThemeLight, angularThemeDark];
  /** Where the board finds its pictures: the photo "mug" is the file assets/mug.webp of this app. */
  readonly assetStorage = {
    providers: [HttpAssetProvider.with({ resolveUrl: id => `assets/${encodeURIComponent(id)}.webp`, quiet: true })],
  };
  readonly widgets: UpmadeWidgetRegistration[] = [
    {
      widget: photoWidget,
      services: {
        // Runs in the app, not in the widget. So an API key stays on your side.
        'remove-background': async ({ image }: { image: Blob }, { caller }) => {
          this.log.update(lines => [...lines, `remove-background (${caller})`, `← ${describe(image)}`]);
          const cutout = await removeBackground(image);
          this.log.update(lines => [...lines, `→ ${describe(cutout)}`]);
          return { image: cutout };
        },
      },
    },
  ];

  async onReady(): Promise<void> {
    const data = { name: 'Mug', original: { $asset: 'mug' } };
    this.photo.set(await this.editor().addWidget(photoWidget, { x: -170, y: -205, width: 340, height: 340, data }));
  }

  async removePhotoBackground(): Promise<void> {
    const photo = this.photo();
    if (!photo) return;

    await this.editor().callWidget(photo, 'remove_background', {});
  }
}

function describe(image: Blob): string {
  return `${image.type}, ${Math.round(image.size / 1024)} KB`;
}
